import type { NextApiRequest, NextApiResponse } from 'next'
import { iniciarPixAutomatico } from '@/server/services/paymentService'

/**
 * Endpoint POST /api/public/orders/[id]/pix-auto
 * Gera (ou recupera) a cobrança Pix Automático (BR Code EMV) para um pedido em pré-compra.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', ['POST'])
    return res.status(405).json({ error: 'Método não permitido.' })
  }

  const orderId = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id
  if (!orderId) {
    return res.status(400).json({ error: 'ID do pedido não informado.' })
  }

  try {
    const payment = await iniciarPixAutomatico(orderId)
    return res.status(200).json({ payment })
  } catch (erro) {
    const mensagem =
      erro instanceof Error
        ? erro.message
        : 'Não foi possível gerar a cobrança Pix automática.'
    return res.status(400).json({ error: mensagem })
  }
}
