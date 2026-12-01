import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth/next'
import { z } from 'zod'
import { authOptions } from '@/server/auth'
import { criarCobrancaPlataforma } from '@/server/services/billingService'

const esquemaCheckout = z.object({
  chargeType: z.enum(['SINGLE_RAFFLE', 'PRO_PLAN']),
  raffleId: z.string().trim().optional(),
})

/**
 * Endpoint POST /api/billing/checkout
 * Gera uma cobrança Pix (QR Code + BR Code) para Preço Único (R$ 19,90)
 * ou assinatura do Plano Organizador Pro (R$ 49,90/mês).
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
    })

    return res.status(201).json({ charge })
  } catch (erro) {
    const mensagem =
      erro instanceof Error ? erro.message : 'Erro ao iniciar cobrança.'
    return res.status(400).json({ error: mensagem })
  }
}
