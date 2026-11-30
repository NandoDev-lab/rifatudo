import type { NextApiRequest, NextApiResponse } from 'next'
import { z } from 'zod'
import { processarWebhookPix } from '@/server/services/paymentService'

const esquemaWebhook = z.object({
  providerRef: z.string().trim().min(3, 'Identificador da cobrança ausente.'),
  status: z.enum(['CONFIRMED', 'REJECTED']).default('CONFIRMED'),
})

/**
 * Endpoint POST /api/webhooks/pix
 * Processa notificações de liquidação do gateway Pix de forma idempotente.
 * - Em produção exige o cabeçalho x-pix-webhook-secret igual a PIX_WEBHOOK_SECRET.
 * - Em modo simulador local permite confirmar cobranças "pix_sim_*" diretamente para testes.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', ['POST'])
    return res.status(405).json({ error: 'Método não permitido.' })
  }

  const validacao = esquemaWebhook.safeParse(req.body)
  if (!validacao.success) {
    return res.status(400).json({ error: 'Payload de webhook Pix inválido.' })
  }

  const { providerRef, status } = validacao.data
  const segredoConfigurado = process.env.PIX_WEBHOOK_SECRET
  const segredoRecebido = req.headers['x-pix-webhook-secret']
  const ehSimuladorLocal =
    (process.env.PIX_GATEWAY_PROVIDER || 'simulator') === 'simulator' &&
    providerRef.startsWith('pix_sim_')

  // Valida assinatura/segredo quando não for uma simulação local controlada
  if (!ehSimuladorLocal) {
    if (!segredoConfigurado || segredoRecebido !== segredoConfigurado) {
      return res.status(401).json({ error: 'Assinatura de webhook Pix inválida.' })
    }
  }

  try {
    const resultado = await processarWebhookPix({
      providerRef,
      eventStatus: status,
    })

    return res.status(200).json({
      message: 'Webhook Pix processado com sucesso.',
      result: resultado,
    })
  } catch (erro) {
    const mensagem =
      erro instanceof Error ? erro.message : 'Erro ao processar webhook Pix.'
    return res.status(409).json({ error: mensagem })
  }
}
