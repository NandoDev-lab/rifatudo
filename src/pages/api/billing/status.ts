import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth/next'
import { authOptions } from '@/server/auth'
import {
  LIMITE_GRATUITO_COTAS,
  MAX_COTAS_CARTELA,
  obterStatusPlanoUsuario,
  PASSO_COTAS,
  PLANO_PRO_VALOR,
  VALOR_POR_BLOCO_10_COTAS,
} from '@/server/services/billingService'

/**
 * Endpoint GET /api/billing/status
 * Retorna o plano atual do organizador autenticado, limites de cotas e valores vigentes.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', ['GET'])
    return res.status(405).json({ error: 'Método não permitido.' })
  }

  const session = await getServerSession(req, res, authOptions)
  if (!session?.user?.id) {
    return res.status(401).json({ error: 'Autenticação necessária.' })
  }

  const plan = await obterStatusPlanoUsuario(session.user.id)
  return res.status(200).json({
    plan,
    limits: {
      freeTicketLimit: LIMITE_GRATUITO_COTAS,
      ticketStep: PASSO_COTAS,
      maxTickets: MAX_COTAS_CARTELA,
    },
    prices: {
      perTenExtraTickets: VALOR_POR_BLOCO_10_COTAS,
      proPlan: PLANO_PRO_VALOR,
    },
  })
}
