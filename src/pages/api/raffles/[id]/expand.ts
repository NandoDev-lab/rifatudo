import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth/next'
import { z } from 'zod'
import { authOptions } from '@/server/auth'
import { prisma } from '@/server/db'
import {
  adicionarCotasNumericasNaTransacao,
  calcularValorExpansaoCotas,
  MAX_COTAS_CARTELA,
  obterStatusPlanoUsuario,
  PASSO_COTAS,
} from '@/server/services/billingService'
import { invalidarCacheCartela } from '@/server/services/orderService'

const esquemaExpandir = z.object({
  extraTickets: z.coerce
    .number()
    .int()
    .min(PASSO_COTAS, 'O aumento mínimo é de 10 cotas.')
    .max(MAX_COTAS_CARTELA)
    .refine((n) => n % PASSO_COTAS === 0, 'O aumento deve ser de 10 em 10 cotas.')
    .default(10),
})

/**
 * Endpoint POST /api/raffles/[id]/expand
 * Permite adicionar +10 (ou múltiplo de 10) novos números a uma rifa existente até o teto de 100.
 * - Plano Pro ativo: gera imediatamente as novas cotas sem custo adicional;
 * - Plano Gratuito: retorna 402 Payment Required para abrir o checkout de expansão (R$ 5,00 / +10 cotas).
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', ['POST'])
    return res.status(405).json({ error: 'Método não permitido.' })
  }

  const session = await getServerSession(req, res, authOptions)
  if (!session?.user?.id) {
    return res.status(401).json({ error: 'Autenticação necessária.' })
  }

  const raffleId = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id
  if (!raffleId) {
    return res.status(400).json({ error: 'ID da rifa ausente.' })
  }

  const validacao = esquemaExpandir.safeParse(req.body ?? {})
  if (!validacao.success) {
    return res.status(400).json({
      error: validacao.error.issues[0]?.message || 'Quantidade de expansão inválida.',
    })
  }

  const { extraTickets } = validacao.data

  const rifa = await prisma.raffle.findUnique({
    where: { id: raffleId },
    select: {
      id: true,
      ownerId: true,
      title: true,
      boardType: true,
      totalTickets: true,
      status: true,
    },
  })

  if (!rifa) {
    return res.status(404).json({ error: 'Rifa não encontrada.' })
  }

  if (rifa.ownerId !== session.user.id) {
    return res.status(403).json({ error: 'Sem permissão para expandir esta rifa.' })
  }

  if (rifa.boardType !== 'NUMBERS') {
    return res.status(400).json({
      error: 'A expansão de +10 números está disponível apenas para Cartela de Números.',
    })
  }

  if (rifa.status === 'COMPLETED') {
    return res.status(400).json({
      error: 'Não é possível adicionar números a uma rifa já sorteada.',
    })
  }

  if (rifa.totalTickets + extraTickets > MAX_COTAS_CARTELA) {
    return res.status(400).json({
      error: `Limite máximo de ${MAX_COTAS_CARTELA} números atingido (atual: ${rifa.totalTickets}).`,
    })
  }

  const plano = await obterStatusPlanoUsuario(session.user.id)
  if (!plano.isProActive) {
    const amount = calcularValorExpansaoCotas(extraTickets)
    return res.status(402).json({
      error: `Para adicionar +${extraTickets} cotas, efetive a expansão (R$ ${amount
        .toFixed(2)
        .replace('.', ',')}) ou ative o Plano Organizador Pro.`,
      requiresPayment: true,
      raffleId: rifa.id,
      extraTickets,
      amount,
    })
  }

  try {
    const resultado = await prisma.$transaction((tx) =>
      adicionarCotasNumericasNaTransacao(tx, rifa.id, extraTickets)
    )

    invalidarCacheCartela(rifa.id)

    return res.status(200).json({
      message: `+${extraTickets} novos números adicionados à cartela pelo seu Plano Pro!`,
      totalTickets: resultado.novoTotal,
      addedCodes: resultado.codigosAdicionados,
    })
  } catch (erro) {
    const mensagem =
      erro instanceof Error ? erro.message : 'Erro ao expandir cotas.'
    return res.status(400).json({ error: mensagem })
  }
}
