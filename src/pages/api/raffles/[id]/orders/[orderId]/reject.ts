import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth/next'
import { authOptions } from '@/server/auth'
import { recusarComprovanteManual } from '@/server/services/paymentService'
import { invalidarCacheCartela } from '@/server/services/orderService'

/**
 * Endpoint POST /api/raffles/[id]/orders/[orderId]/reject
 * Restrito ao dono da rifa: recusa o comprovante de Pix Manual
 * e libera as cotas de volta para AVAILABLE caso não haja outros interessados ativos.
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
  const orderId = Array.isArray(req.query.orderId)
    ? req.query.orderId[0]
    : req.query.orderId

  if (!raffleId || !orderId) {
    return res.status(400).json({ error: 'Parâmetros inválidos.' })
  }

  try {
    const resultado = await recusarComprovanteManual({
      ownerId: session.user.id,
      raffleId,
      orderId,
    })

    invalidarCacheCartela(raffleId)

    return res.status(200).json({
      message: 'Comprovante recusado e status da cartela atualizado.',
      result: resultado,
    })
  } catch (erro) {
    const mensagem =
      erro instanceof Error ? erro.message : 'Não foi possível recusar o comprovante.'
    const status = mensagem.includes('permissão') ? 403 : 400
    return res.status(status).json({ error: mensagem })
  }
}
