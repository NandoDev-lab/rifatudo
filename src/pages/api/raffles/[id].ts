import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth/next'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { authOptions } from '@/server/auth'
import { prisma } from '@/server/db'
import {
  calcularValorPublicacaoRifa,
  usuarioPodePublicarRifa,
} from '@/server/services/billingService'
import { reagendarLembretesSorteio } from '@/server/services/notificationService'

// Esquema completo de edição de uma rifa existente pelo organizador
const esquemaAtualizarRifa = z.object({
  title: z
    .string()
    .trim()
    .min(3, 'O título precisa ter pelo menos 3 caracteres.')
    .max(120, 'Título muito longo.')
    .optional(),
  description: z.string().trim().max(1000).optional().nullable(),
  themeKey: z.string().trim().min(1).max(60).optional(),
  status: z.enum(['DRAFT', 'ACTIVE', 'CANCELLED']).optional(),
  visibility: z.enum(['PUBLIC', 'UNLISTED']).optional(),
  paymentMode: z.enum(['MANUAL', 'AUTO', 'BOTH']).optional(),
  manualPixKey: z.string().trim().max(180).optional().nullable(),
  rules: z.array(z.string().max(240)).max(3).optional(),
  drawDate: z.string().trim().optional().nullable(),
})

/**
 * Endpoint /api/raffles/[id]
 * - GET: consulta detalhes e cotas de uma rifa do organizador autenticado.
 * - PATCH: edita dados/regras/data do sorteio (reagendando e-mails) ou altera status/visibilidade.
 * - DELETE: exclui a rifa caso ainda não existam cotas pagas.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  const session = await getServerSession(req, res, authOptions)
  if (!session?.user?.id) {
    return res.status(401).json({ error: 'Autenticação necessária.' })
  }

  const raffleId = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id
  if (!raffleId) {
    return res.status(400).json({ error: 'Identificador da rifa ausente.' })
  }

  const rifa = await prisma.raffle.findUnique({
    where: { id: raffleId },
  })

  if (!rifa) {
    return res.status(404).json({ error: 'Rifa não encontrada.' })
  }

  if (rifa.ownerId !== session.user.id) {
    return res.status(403).json({ error: 'Você não tem permissão para alterar esta rifa.' })
  }

  if (req.method === 'GET') {
    const cotas = await prisma.ticket.findMany({
      where: { raffleId: rifa.id },
      orderBy: { code: 'asc' },
      select: { id: true, code: true, status: true },
    })

    return res.status(200).json({
      raffle: {
        ...rifa,
        ticketPrice: Number(rifa.ticketPrice),
        prizeCashValue:
          rifa.prizeCashValue != null ? Number(rifa.prizeCashValue) : null,
      },
      tickets: cotas,
    })
  }

  if (req.method === 'PATCH') {
    const validacao = esquemaAtualizarRifa.safeParse(req.body)
    if (!validacao.success) {
      return res.status(400).json({
        error:
          validacao.error.issues[0]?.message || 'Dados inválidos para atualização.',
      })
    }

    if (rifa.status === 'COMPLETED') {
      return res.status(400).json({
        error: 'Não é possível editar uma rifa que já foi sorteada.',
      })
    }

    const dados = validacao.data
    const modoFinal = dados.paymentMode ?? rifa.paymentMode
    const chavePixFinal =
      dados.manualPixKey !== undefined
        ? dados.manualPixKey?.trim() || null
        : rifa.manualPixKey
    const statusFinal = dados.status ?? rifa.status

    // Se o organizador está tentando publicar a rifa, libera grátis até 10 cotas ou exige expansão/Pro
    if (dados.status === 'ACTIVE' && rifa.status !== 'ACTIVE') {
      const podePublicar = await usuarioPodePublicarRifa(
        session.user.id,
        rifa.totalTickets,
        rifa.publicationPaid
      )
      if (!podePublicar) {
        const valorExpansao = calcularValorPublicacaoRifa(rifa.totalTickets)
        return res.status(402).json({
          error: `Cartelas acima de 10 cotas exigem pagamento de expansão (R$ ${valorExpansao
            .toFixed(2)
            .replace('.', ',')}) ou Plano Organizador Pro.`,
          requiresPayment: true,
          raffleId: rifa.id,
          totalTickets: rifa.totalTickets,
          expansionAmount: valorExpansao,
        })
      }
    }

    // Impede publicar/manter ativa sem chave Pix quando modo manual está habilitado
    if (
      statusFinal === 'ACTIVE' &&
      (modoFinal === 'MANUAL' || modoFinal === 'BOTH') &&
      !chavePixFinal
    ) {
      return res.status(400).json({
        error: 'Informe uma chave Pix para usar o modo de recebimento manual.',
      })
    }

    let novaDataSorteio: Date | null | undefined = undefined
    if (dados.drawDate !== undefined) {
      if (!dados.drawDate) {
        novaDataSorteio = null
      } else {
        const parsed = new Date(`${dados.drawDate}T12:00:00.000Z`)
        if (Number.isNaN(parsed.getTime())) {
          return res.status(400).json({ error: 'Data do sorteio inválida.' })
        }
        novaDataSorteio = parsed
      }
    }

    const regrasLimpas =
      dados.rules !== undefined
        ? dados.rules.map((r) => r.trim()).filter(Boolean)
        : undefined

    // Se usuário tem Pro ativo e está publicando agora, já marca publicationPaid = true
    const marcarPagaPorPro = dados.status === 'ACTIVE' && !rifa.publicationPaid

    const atualizada = await prisma.raffle.update({
      where: { id: rifa.id },
      data: {
        ...(dados.title !== undefined ? { title: dados.title } : {}),
        ...(dados.description !== undefined
          ? { description: dados.description || null }
          : {}),
        ...(dados.themeKey !== undefined ? { themeKey: dados.themeKey } : {}),
        ...(dados.status !== undefined ? { status: dados.status } : {}),
        ...(dados.visibility !== undefined
          ? { visibility: dados.visibility }
          : {}),
        ...(dados.paymentMode !== undefined
          ? { paymentMode: dados.paymentMode }
          : {}),
        ...(dados.manualPixKey !== undefined
          ? { manualPixKey: chavePixFinal }
          : {}),
        ...(regrasLimpas !== undefined
          ? { rules: regrasLimpas.length > 0 ? regrasLimpas : Prisma.JsonNull }
          : {}),
        ...(novaDataSorteio !== undefined ? { drawDate: novaDataSorteio } : {}),
        ...(marcarPagaPorPro ? { publicationPaid: true } : {}),
      },
    })

    // Reagenda automaticamente os lembretes por e-mail caso a data do sorteio tenha sido alterada
    let resumoLembretes: {
      atualizados: number
      criados: number
      cancelados: number
    } | null = null

    if (novaDataSorteio !== undefined) {
      resumoLembretes = await reagendarLembretesSorteio(
        atualizada.id,
        novaDataSorteio
      )
    }

    return res.status(200).json({
      message: 'Rifa atualizada com sucesso!',
      raffle: {
        id: atualizada.id,
        slug: atualizada.slug,
        title: atualizada.title,
        status: atualizada.status,
        visibility: atualizada.visibility,
        drawDate: atualizada.drawDate ? atualizada.drawDate.toISOString() : null,
      },
      remindersUpdated: resumoLembretes,
    })
  }

  if (req.method === 'DELETE') {
    const cotasPagas = await prisma.ticket.count({
      where: { raffleId: rifa.id, status: 'PAID' },
    })

    if (cotasPagas > 0) {
      return res.status(409).json({
        error: 'Não é possível excluir uma rifa que já possui cotas pagas.',
      })
    }

    await prisma.raffle.delete({ where: { id: rifa.id } })
    return res.status(200).json({ message: 'Rifa excluída com sucesso.' })
  }

  res.setHeader('Allow', ['GET', 'PATCH', 'DELETE'])
  return res.status(405).json({ error: 'Método não permitido.' })
}
