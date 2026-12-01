import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth/next'
import { z } from 'zod'
import { authOptions } from '@/server/auth'
import {
  criarRifaComCotas,
  listarRifasDoOrganizador,
} from '@/server/services/raffleService'
import { obterStatusPlanoUsuario } from '@/server/services/billingService'

// Converte string monetária em formato brasileiro ("1.500,50" ou "15.50") para número
function parseValorMonetario(valor: unknown): number {
  if (typeof valor === 'number') return valor
  if (typeof valor !== 'string') return NaN

  const texto = valor.trim().replace(/[R$\s]/g, '')
  if (!texto) return NaN

  // Se houver vírgula, assume separador decimal brasileiro e remove pontos de milhar
  const normalizado = texto.includes(',')
    ? texto.replace(/\./g, '').replace(',', '.')
    : texto

  return Number(normalizado)
}

// Esquema de validação para criação/publicação de uma nova rifa
const esquemaCriarRifa = z
  .object({
    title: z
      .string()
      .trim()
      .min(3, 'Informe um título com pelo menos 3 caracteres.')
      .max(120, 'O título deve ter no máximo 120 caracteres.'),
    description: z.string().trim().max(1000).optional().or(z.literal('')),
    themeKey: z.string().trim().min(1).max(60).default('azulDegrade'),
    boardType: z.enum(['NUMBERS', 'NAMES']),
    prizeType: z.enum(['CASH', 'OBJECT']),
    prizeTitle: z.string().trim().max(140).optional().or(z.literal('')),
    prizeCashValue: z.union([z.string(), z.number()]).optional().nullable(),
    prizeImageUrl: z.string().trim().max(500).optional().nullable(),
    ticketPrice: z.union([z.string(), z.number()]),
    totalTickets: z.coerce.number().int().min(2).max(10000).default(100),
    customNames: z.array(z.string()).optional(),
    visibility: z.enum(['PUBLIC', 'UNLISTED']).default('PUBLIC'),
    paymentMode: z.enum(['MANUAL', 'AUTO', 'BOTH']).default('BOTH'),
    manualPixKey: z.string().trim().max(180).optional().or(z.literal('')),
    rules: z.array(z.string().max(240)).max(3).optional(),
    drawDate: z.string().trim().optional().or(z.literal('')),
    publishNow: z.boolean().default(true),
  })
  .superRefine((dados, ctx) => {
    const precoCota = parseValorMonetario(dados.ticketPrice)
    if (!Number.isFinite(precoCota) || precoCota <= 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['ticketPrice'],
        message: 'Informe um valor por cota maior que zero.',
      })
    }

    if (dados.prizeType === 'CASH') {
      const valorPremio = parseValorMonetario(dados.prizeCashValue)
      if (!Number.isFinite(valorPremio) || valorPremio <= 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['prizeCashValue'],
          message: 'Informe o valor do prêmio em dinheiro.',
        })
      }
    } else if (!dados.prizeTitle || dados.prizeTitle.trim().length < 2) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['prizeTitle'],
        message: 'Informe o nome do prêmio físico (objeto).',
      })
    }

    if (
      (dados.paymentMode === 'MANUAL' || dados.paymentMode === 'BOTH') &&
      dados.publishNow &&
      (!dados.manualPixKey || dados.manualPixKey.trim().length < 3)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['manualPixKey'],
        message: 'Informe sua chave Pix para ativar o recebimento manual.',
      })
    }

    if (dados.boardType === 'NAMES') {
      const nomesValidos = (dados.customNames ?? [])
        .map((n) => n.trim())
        .filter(Boolean)
      if (nomesValidos.length < 2) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['customNames'],
          message: 'Informe pelo menos 2 nomes para gerar a cartela de nomes.',
        })
      }
    }
  })

/**
 * Endpoint /api/raffles
 * - GET: lista as rifas criadas pelo organizador autenticado.
 * - POST: valida, persiste uma nova rifa e gera todas as cotas no PostgreSQL.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  const session = await getServerSession(req, res, authOptions)
  if (!session?.user?.id) {
    return res.status(401).json({ error: 'Você precisa estar logado para acessar este recurso.' })
  }

  if (req.method === 'GET') {
    try {
      const rifas = await listarRifasDoOrganizador(session.user.id)
      return res.status(200).json({ raffles: rifas })
    } catch (erro) {
      console.error('[api/raffles GET] Erro ao listar rifas:', erro)
      return res.status(500).json({ error: 'Erro interno ao buscar suas rifas.' })
    }
  }

  if (req.method === 'POST') {
    const validacao = esquemaCriarRifa.safeParse(req.body)
    if (!validacao.success) {
      return res.status(400).json({
        error: validacao.error.issues[0]?.message || 'Dados da rifa inválidos.',
      })
    }

    const dados = validacao.data
    const ticketPrice = parseValorMonetario(dados.ticketPrice)
    const prizeCashValue =
      dados.prizeType === 'CASH'
        ? parseValorMonetario(dados.prizeCashValue)
        : null

    let dataSorteio: Date | null = null
    if (dados.drawDate) {
      const parsed = new Date(`${dados.drawDate}T12:00:00.000Z`)
      if (Number.isNaN(parsed.getTime())) {
        return res.status(400).json({ error: 'Data do sorteio inválida.' })
      }
      dataSorteio = parsed
    }

    try {
      // Verifica se o organizador já possui Plano Pro ativo para publicação imediata
      const plano = await obterStatusPlanoUsuario(session.user.id)
      const exigePagamentoPublicacao = dados.publishNow && !plano.isProActive
      const publicarAgora = dados.publishNow && plano.isProActive

      const rifa = await criarRifaComCotas({
        ownerId: session.user.id,
        title: dados.title,
        description: dados.description || undefined,
        themeKey: dados.themeKey,
        boardType: dados.boardType,
        prizeType: dados.prizeType,
        prizeTitle: dados.prizeTitle || undefined,
        prizeCashValue,
        prizeImageUrl: dados.prizeImageUrl || null,
        ticketPrice,
        totalTickets: dados.totalTickets,
        customNames: dados.customNames,
        visibility: dados.visibility,
        paymentMode: dados.paymentMode,
        manualPixKey: dados.manualPixKey || undefined,
        rules: dados.rules,
        drawDate: dataSorteio,
        publishNow: publicarAgora,
        publicationPaid: publicarAgora,
      })

      return res.status(201).json({
        message: publicarAgora
          ? 'Rifa publicada com sucesso pelo seu Plano Pro!'
          : exigePagamentoPublicacao
          ? 'Rifa salva como rascunho! Escolha Preço Único ou Plano Pro para publicar.'
          : 'Rascunho salvo com sucesso!',
        requiresBilling: exigePagamentoPublicacao,
        raffle: {
          id: rifa.id,
          slug: rifa.slug,
          title: rifa.title,
          status: rifa.status,
          totalTickets: rifa.totalTickets,
        },
      })
    } catch (erro) {
      const mensagem =
        erro instanceof Error ? erro.message : 'Erro interno ao criar a rifa.'
      console.error('[api/raffles POST] Erro ao criar rifa:', erro)
      return res.status(400).json({ error: mensagem })
    }
  }

  res.setHeader('Allow', ['GET', 'POST'])
  return res.status(405).json({ error: 'Método não permitido.' })
}
