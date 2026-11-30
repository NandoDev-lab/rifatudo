import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth/next'
import { authOptions } from '@/server/auth'
import { aprovarComprovanteManual } from '@/server/services/paymentService'

/**
 * Endpoint POST /api/raffles/[id]/orders/[orderId]/approve
 * Restrito ao dono da rifa: aprova o comprovante de Pix Manual,
 * confirma o comprador definitivamente nas cotas e encerra concorrentes como SUPERSEDED.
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
    const resultado = await aprovarComprovanteManual({
      ownerId: session.user.id,
      raffleId,
      orderId,
    })

    return res.status(200).json({
      message: 'Pagamento aprovado! Cota confirmada definitivamente para este comprador.',
      result: resultado,
    })
  } catch (erro) {
    const mensagem =
      erro instanceof Error ? erro.message : 'Não foi possível aprovar o pagamento.'
    const status = mensagem.includes('permissão') ? 403 : 409
    return res.status(status).json({ error: mensagem })
  }
}
