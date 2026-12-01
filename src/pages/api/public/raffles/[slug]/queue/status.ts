import type { NextApiRequest, NextApiResponse } from 'next'
import { prisma } from '@/server/db'
import {
  consultarStatusDaFila,
  QueueCapacityError,
} from '@/server/services/queueService'
import { lerSessaoFilaExistente } from '@/server/services/queueSession'
import {
  registrarVisitanteAtivo,
  verificarRateLimit,
} from '@/server/services/visitorTelemetry'

/**
 * Endpoint GET /api/public/raffles/[slug]/queue/status?entryId=...
 * Atualiza o heartbeat da sessão na fila, consulta a posição FIFO em tempo real
 * e promove automaticamente para ADMITTED (emitindo o token seguro) quando chegar a vez.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', ['GET'])
    return res.status(405).json({ error: 'Método não permitido.' })
  }

  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate')

  const slug = Array.isArray(req.query.slug) ? req.query.slug[0] : req.query.slug
  const entryId = Array.isArray(req.query.entryId)
    ? req.query.entryId[0]
    : req.query.entryId

  if (!slug || !entryId) {
    return res.status(400).json({ error: 'Parâmetros de fila ausentes.' })
  }

  const sessionId = lerSessaoFilaExistente(req)
  if (!sessionId) {
    return res.status(401).json({
      error: 'Sessão de fila não identificada. Clique novamente para entrar na fila.',
      code: 'SESSION_MISSING',
    })
  }

  registrarVisitanteAtivo(sessionId)

  // Limite de frequência de polling por sessão (evita loops abusivos)
  const limite = verificarRateLimit({
    key: `queue_status:sess:${sessionId}`,
    maxRequests: 45,
    windowMs: 60 * 1000,
  })
  if (!limite.allowed) {
    res.setHeader('Retry-After', String(limite.retryAfterSeconds))
    return res.status(429).json({
      error: 'Consultas muito frequentes à fila. Aguardando próximo ciclo.',
      retryAfterSeconds: limite.retryAfterSeconds,
    })
  }

  try {
    const rifa = await prisma.raffle.findUnique({
      where: { slug },
      select: { id: true, status: true },
    })

    if (!rifa || rifa.status !== 'ACTIVE') {
      return res.status(404).json({ error: 'Rifa indisponível no momento.' })
    }

    const queue = await consultarStatusDaFila({
      raffleId: rifa.id,
      entryId,
      sessionId,
    })

    return res.status(200).json({ queue })
  } catch (erro) {
    if (erro instanceof QueueCapacityError) {
      return res.status(erro.statusCode).json({
        error: erro.message,
        code: erro.code,
      })
    }
    console.error('[api/public/raffles/queue/status] Erro:', erro)
    return res.status(500).json({ error: 'Erro ao atualizar sua posição na fila.' })
  }
}
