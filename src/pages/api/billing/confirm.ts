import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth/next'
import { z } from 'zod'
import { authOptions } from '@/server/auth'
import { confirmarCobrancaPlataforma } from '@/server/services/billingService'

const esquemaConfirmar = z.object({
  chargeId: z.string().trim().min(5, 'Identificador da cobrança inválido.'),
})

/**
 * Endpoint POST /api/billing/confirm
 * Efetiva a cobrança da plataforma (acionado pelo botão simulador local de compra)
 * liberando imediatamente a publicação da rifa (Preço Único) ou o Plano Pro por 30 dias.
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

  const validacao = esquemaConfirmar.safeParse(req.body)
  if (!validacao.success) {
    return res.status(400).json({ error: 'Cobrança não informada.' })
  }

  try {
    const result = await confirmarCobrancaPlataforma({
      userId: session.user.id,
      chargeId: validacao.data.chargeId,
    })

    return res.status(200).json({
      message:
        result.chargeType === 'PRO_PLAN'
          ? 'Plano Organizador Pro ativado com sucesso!'
          : result.chargeType === 'EXPAND_TICKETS'
          ? 'Expansão confirmada! Novas cotas adicionadas à sua cartela.'
          : 'Expansão de publicação confirmada! Sua rifa já está no ar.',
      result,
    })
  } catch (erro) {
    const mensagem =
      erro instanceof Error ? erro.message : 'Erro ao efetivar pagamento.'
    return res.status(400).json({ error: mensagem })
  }
}
