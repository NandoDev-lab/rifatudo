import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth/next'
import { z } from 'zod'
import { authOptions } from '@/server/auth'
import { prisma } from '@/server/db'

const esquemaAtualizarRifa = z.object({
  status: z.enum(['DRAFT', 'ACTIVE', 'CANCELLED']).optional(),
  visibility: z.enum(['PUBLIC', 'UNLISTED']).optional(),
})

/**
 * Endpoint /api/raffles/[id]
 * - GET: consulta detalhes e cotas de uma rifa do organizador autenticado.
 * - PATCH: altera status (rascunho/ativa/cancelada) ou visibilidade (pública/privada).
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

  // Confirma existência e propriedade da rifa antes de qualquer operação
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
      return res.status(400).json({ error: 'Dados inválidos para atualização.' })
    }

    if (rifa.status === 'COMPLETED') {
      return res.status(400).json({
        error: 'Não é possível alterar o status de uma rifa que já foi sorteada.',
      })
    }

    // Impede publicar sem chave Pix caso o modo manual esteja ativo
    if (
      validacao.data.status === 'ACTIVE' &&
      (rifa.paymentMode === 'MANUAL' || rifa.paymentMode === 'BOTH') &&
      !rifa.manualPixKey
    ) {
      return res.status(400).json({
        error: 'Esta rifa exige uma chave Pix cadastrada antes de ser publicada.',
      })
    }

    const atualizada = await prisma.raffle.update({
      where: { id: rifa.id },
      data: {
        ...(validacao.data.status ? { status: validacao.data.status } : {}),
        ...(validacao.data.visibility
          ? { visibility: validacao.data.visibility }
          : {}),
      },
    })

    return res.status(200).json({
      message: 'Rifa atualizada com sucesso.',
      raffle: {
        id: atualizada.id,
        slug: atualizada.slug,
        status: atualizada.status,
        visibility: atualizada.visibility,
      },
    })
  }

  if (req.method === 'DELETE') {
    // Bloqueia exclusão se já houver participantes com cotas pagas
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
