import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth/next'
import { authOptions } from '@/server/auth'
import {
  obterStatusPlanoUsuario,
  PLANO_PRO_VALOR,
  PRECO_UNICO_VALOR,
} from '@/server/services/billingService'

/**
 * Endpoint GET /api/billing/status
 * Retorna o plano atual do organizador autenticado e os preços vigentes da plataforma.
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
    prices: {
      singleRaffle: PRECO_UNICO_VALOR,
      proPlan: PLANO_PRO_VALOR,
    },
  })
}
