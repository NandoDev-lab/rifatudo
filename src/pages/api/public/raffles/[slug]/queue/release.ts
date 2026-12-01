import type { NextApiRequest, NextApiResponse } from 'next'
import { prisma } from '@/server/db'
import { liberarEntradaDaFila } from '@/server/services/queueService'
import { lerSessaoFilaExistente } from '@/server/services/queueSession'

/**
 * Endpoint POST /api/public/raffles/[slug]/queue/release
 * Libera idempotentemente a vaga (ou sai da fila) quando o comprador cancela ou fecha a aba,
 * promovendo imediatamente o próximo comprador da fila.
 * Aceita JSON normal ou texto enviado via navigator.sendBeacon.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', ['POST'])
    return res.status(405).json({ error: 'Método não permitido.' })
  }

  res.setHeader('Cache-Control', 'no-store')

  const slug = Array.isArray(req.query.slug) ? req.query.slug[0] : req.query.slug
  if (!slug) {
    return res.status(400).json({ error: 'Slug da rifa não informado.' })
  }

  const sessionId = lerSessaoFilaExistente(req)
  if (!sessionId) {
    return res.status(200).json({ released: false })
  }

  let bodyObj: { entryId?: string; reason?: string } = {}
  if (typeof req.body === 'string') {
    try {
      bodyObj = JSON.parse(req.body) as { entryId?: string; reason?: string }
    } catch {
      bodyObj = {}
    }
  } else if (req.body && typeof req.body === 'object') {
    bodyObj = req.body as { entryId?: string; reason?: string }
  }

  const entryId = bodyObj.entryId?.trim()
  if (!entryId) {
    return res.status(400).json({ error: 'Identificador da entrada na fila ausente.' })
  }

  try {
    const rifa = await prisma.raffle.findUnique({
      where: { slug },
      select: { id: true },
    })

    if (!rifa) {
      return res.status(404).json({ error: 'Rifa não encontrada.' })
    }

    const resultado = await liberarEntradaDaFila({
      raffleId: rifa.id,
      entryId,
      sessionId,
      reason: bodyObj.reason === 'FAILED' ? 'FAILED' : 'CANCELLED',
    })

    return res.status(200).json(resultado)
  } catch (erro) {
    console.error('[api/public/raffles/queue/release] Erro ao liberar vaga:', erro)
    return res.status(500).json({ error: 'Erro ao liberar vaga.' })
  }
}
