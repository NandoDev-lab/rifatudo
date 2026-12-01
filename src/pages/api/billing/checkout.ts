import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth/next'
import { z } from 'zod'
import { authOptions } from '@/server/auth'
import { criarCobrancaPlataforma } from '@/server/services/billingService'

const esquemaCheckout = z.object({
  chargeType: z.enum(['SINGLE_RAFFLE', 'EXPAND_TICKETS', 'PRO_PLAN']),
  raffleId: z.string().trim().optional(),
  extraTickets: z.coerce.number().int().min(0).max(100).optional(),
})

/**
 * Endpoint POST /api/billing/checkout
 * Gera cobrança Pix (QR Code + BR Code) para:
 * - SINGLE_RAFFLE: liberar cartela acima de 10 cotas (R$ 5,00 por bloco de +10 extras)
 * - EXPAND_TICKETS: adicionar +10 (ou múltiplo de 10) novas cotas em rifa já existente (máx. 100)
 * - PRO_PLAN: Plano Organizador Pro (R$ 49,90 / 30 dias, até 100 cotas em rifas ilimitadas)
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

  const validacao = esquemaCheckout.safeParse(req.body)
  if (!validacao.success) {
    return res.status(400).json({ error: 'Modalidade de cobrança inválida.' })
  }

  try {
    const charge = await criarCobrancaPlataforma({
      userId: session.user.id,
      chargeType: validacao.data.chargeType,
      raffleId: validacao.data.raffleId,
      extraTickets: validacao.data.extraTickets,
    })

    return res.status(201).json({ charge })
  } catch (erro) {
    const mensagem =
      erro instanceof Error ? erro.message : 'Erro ao iniciar cobrança.'
    return res.status(400).json({ error: mensagem })
  }
}
