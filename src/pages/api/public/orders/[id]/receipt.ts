import type { NextApiRequest, NextApiResponse } from 'next'
import { z } from 'zod'
import { enviarComprovantePixManual } from '@/server/services/paymentService'

// Aumenta o limite do body parser para aceitar imagens de comprovante em base64 (até ~4 MB)
export const config = {
  api: {
    bodyParser: {
      sizeLimit: '6mb',
    },
  },
}

const esquemaComprovante = z.object({
  mimeType: z.string().min(1, 'Tipo do arquivo de comprovante obrigatório.'),
  dataBase64: z.string().min(10, 'Imagem do comprovante inválida.'),
})

/**
 * Endpoint POST /api/public/orders/[id]/receipt
 * Recebe a imagem do comprovante de Pix Manual e coloca o pedido em AWAITING_APPROVAL.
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

  const validacao = esquemaComprovante.safeParse(req.body)
  if (!validacao.success) {
    return res.status(400).json({
      error: validacao.error.issues[0]?.message || 'Dados do comprovante inválidos.',
    })
  }

  try {
    const resultado = await enviarComprovantePixManual({
      orderId,
      mimeType: validacao.data.mimeType,
      dataBase64: validacao.data.dataBase64,
    })

    return res.status(200).json({
      message: 'Comprovante enviado! Aguardando confirmação do organizador.',
      ...resultado,
    })
  } catch (erro) {
    const mensagem =
      erro instanceof Error ? erro.message : 'Erro ao enviar comprovante.'
    return res.status(400).json({ error: mensagem })
  }
}
