import type { NextApiRequest, NextApiResponse } from 'next'
import { prisma } from '@/server/db'
import {
  entrarNaFilaDeCompra,
  QueueCapacityError,
  registrarAlertaCapacidade,
} from '@/server/services/queueService'
import {
  extrairIpRequisicao,
  gerarFingerprintAuxiliar,
  obterOuCriarSessaoFila,
} from '@/server/services/queueSession'
import {
  registrarVisitanteAtivo,
  verificarRateLimit,
} from '@/server/services/visitorTelemetry'

/**
 * Endpoint POST /api/public/raffles/[slug]/queue/enter
 * Inicia ou retoma (de forma idempotente) a posição da sessão na fila individual da rifa.
 * - Navegação pública permanece livre; a fila atua apenas ao iniciar uma operação de compra.
 * - Atualiza a página (F5) ou cliques repetidos preservam a mesma posição sem duplicar vagas.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', ['POST'])
    return res.status(405).json({ error: 'Método não permitido.' })
  }

  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate')

  const slug = Array.isArray(req.query.slug) ? req.query.slug[0] : req.query.slug
  if (!slug) {
    return res.status(400).json({ error: 'Slug da rifa não informado.' })
  }

  const { sessionId } = obterOuCriarSessaoFila(req, res)
  const fingerprintHash = gerarFingerprintAuxiliar(req)
  const ip = extrairIpRequisicao(req)
  registrarVisitanteAtivo(sessionId)

  // Limite de frequência por sessão (protege contra scripts repetidos sem afetar outras pessoas no mesmo Wi-Fi)
  const limiteSessao = verificarRateLimit({
    key: `queue_enter:sess:${sessionId}`,
    maxRequests: 25,
    windowMs: 60 * 1000,
  })

  if (!limiteSessao.allowed) {
    if (limiteSessao.recentBlocksLast5Min >= 5) {
      void registrarAlertaCapacidade({
        severity: 'WARNING',
        category: 'RATE_LIMIT_SPIKE',
        message: `Excesso de tentativas na entrada da fila (${limiteSessao.recentBlocksLast5Min} bloqueios nos últimos 5 min).`,
        metadata: { slug, ipHash: fingerprintHash },
      })
    }
    res.setHeader('Retry-After', String(limiteSessao.retryAfterSeconds))
    return res.status(429).json({
      error: `Muitas tentativas em sequência. Aguarde ${limiteSessao.retryAfterSeconds}s e tente novamente.`,
      retryAfterSeconds: limiteSessao.retryAfterSeconds,
    })
  }

  // Proteção auxiliar ampla por IP contra ataques volumétricos (tolerante para redes compartilhadas)
  const limiteIp = verificarRateLimit({
    key: `queue_enter:ip:${ip}`,
    maxRequests: 600,
    windowMs: 60 * 1000,
  })
  if (!limiteIp.allowed) {
    void registrarAlertaCapacidade({
      severity: 'CRITICAL',
      category: 'RATE_LIMIT_SPIKE',
      message: `Rajada anormal de requisições na fila a partir de uma única origem.`,
      metadata: { slug, ipHash: fingerprintHash },
    })
    res.setHeader('Retry-After', String(limiteIp.retryAfterSeconds))
    return res.status(429).json({
      error: 'Tráfego elevado detectado. Tente novamente em instantes.',
      retryAfterSeconds: limiteIp.retryAfterSeconds,
    })
  }

  try {
    const rifa = await prisma.raffle.findUnique({
      where: { slug },
      select: { id: true, status: true },
    })

    if (!rifa || rifa.status !== 'ACTIVE') {
      return res.status(404).json({ error: 'Esta rifa não está ativa para compras.' })
    }

    const resultado = await entrarNaFilaDeCompra({
      raffleId: rifa.id,
      sessionId,
      fingerprintHash,
    })

    return res.status(200).json({ queue: resultado })
  } catch (erro) {
    if (erro instanceof QueueCapacityError) {
      return res.status(erro.statusCode).json({
        error: erro.message,
        code: erro.code,
      })
    }

    console.error('[api/public/raffles/queue/enter] Erro inesperado:', erro)
    void registrarAlertaCapacidade({
      severity: 'CRITICAL',
      category: 'QUEUE_ERROR',
      message: `Erro ao entrar na fila da rifa "${slug}".`,
    })
    return res.status(500).json({
      error: 'Não foi possível verificar a disponibilidade da fila agora. Tente novamente.',
    })
  }
}
