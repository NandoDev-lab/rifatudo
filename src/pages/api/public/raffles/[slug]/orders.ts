import type { NextApiRequest, NextApiResponse } from 'next'
import { z } from 'zod'
import { prisma } from '@/server/db'
import { criarPreCompra } from '@/server/services/orderService'
import {
  finalizarPermissaoPreCompra,
  QueueCapacityError,
  registrarAlertaCapacidade,
  reivindicarPermissaoParaPreCompra,
} from '@/server/services/queueService'
import {
  gerarFingerprintAuxiliar,
  obterOuCriarSessaoFila,
} from '@/server/services/queueSession'
import { verificarRateLimit } from '@/server/services/visitorTelemetry'

// Validação dos dados do comprador no modal de pré-compra (cadastrado ou visitante)
const esquemaPreCompra = z.object({
  ticketCodes: z
    .array(z.string().trim().min(1))
    .min(1, 'Selecione pelo menos um número ou nome.')
    .max(50, 'Você pode selecionar no máximo 50 cotas por pedido.'),
  buyerName: z
    .string()
    .trim()
    .min(2, 'Informe seu nome completo para vincular à cota.')
    .max(120, 'Nome muito longo.'),
  buyerPhone: z
    .string()
    .trim()
    .min(8, 'Informe um WhatsApp ou telefone válido para contato.')
    .max(30, 'Telefone inválido.'),
  buyerEmail: z
    .string()
    .trim()
    .email('Informe um e-mail válido para receber a confirmação da cota e o aviso do sorteio.'),
  queueToken: z.string().trim().min(10).max(160).optional(),
})

/**
 * Endpoint POST /api/public/raffles/[slug]/orders
 * Registra uma pré-compra com validade de 5 minutos para usuário cadastrado ou visitante.
 * - Integrado ao controle de capacidade: valida e consome atomicamente o token temporário
 *   de uso único (ou admite instantaneamente quando há vaga e fila vazia).
 * - Libera a vaga de atendimento IMEDIATAMENTE após registrar a pré-compra (ou em caso de falha),
 *   sem segurar a vaga durante os 5 minutos de espera do pagamento Pix.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', ['POST'])
    return res.status(405).json({ error: 'Método não permitido.' })
  }

  const slug = Array.isArray(req.query.slug) ? req.query.slug[0] : req.query.slug
  if (!slug) {
    return res.status(400).json({ error: 'Slug da rifa não informado.' })
  }

  const { sessionId } = obterOuCriarSessaoFila(req, res)
  const fingerprintHash = gerarFingerprintAuxiliar(req)

  // Proteção leve contra rajada abusiva de criação de pedidos pela mesma sessão
  const limite = verificarRateLimit({
    key: `orders_create:sess:${sessionId}`,
    maxRequests: 20,
    windowMs: 60 * 1000,
  })
  if (!limite.allowed) {
    res.setHeader('Retry-After', String(limite.retryAfterSeconds))
    return res.status(429).json({
      error: `Muitas solicitações de compra seguidas. Aguarde ${limite.retryAfterSeconds}s.`,
      retryAfterSeconds: limite.retryAfterSeconds,
    })
  }

  const validacao = esquemaPreCompra.safeParse(req.body)
  if (!validacao.success) {
    return res.status(400).json({
      error: validacao.error.issues[0]?.message || 'Dados de pré-compra inválidos.',
    })
  }

  const rifa = await prisma.raffle.findUnique({
    where: { slug },
    select: { id: true, status: true },
  })

  if (!rifa || rifa.status !== 'ACTIVE') {
    return res.status(400).json({
      error: 'Esta rifa não está ativa para novas participações.',
    })
  }

  // 1. Reivindica atomicamente a permissão (token de uso único) ou admite na hora se houver vaga
  let claimedEntryId: string
  try {
    const claimed = await reivindicarPermissaoParaPreCompra({
      raffleId: rifa.id,
      sessionId,
      queueToken: validacao.data.queueToken,
      fingerprintHash,
    })
    claimedEntryId = claimed.entryId
  } catch (erro) {
    if (erro instanceof QueueCapacityError) {
      return res.status(erro.statusCode).json({
        error: erro.message,
        code: erro.code,
        queueRequired:
          erro.code === 'QUEUE_REQUIRED' ||
          erro.code === 'QUEUE_TOKEN_EXPIRED' ||
          erro.code === 'INVALID_QUEUE_TOKEN',
      })
    }
    console.error('[api/public/raffles/orders] Erro ao validar vaga da fila:', erro)
    return res.status(500).json({
      error: 'Erro interno ao validar sua vaga de atendimento.',
    })
  }

  // 2. Cria a pré-compra de 5 minutos e libera a vaga de capacidade imediatamente no fim
  try {
    const order = await criarPreCompra({
      slug,
      ticketCodes: validacao.data.ticketCodes,
      buyerName: validacao.data.buyerName,
      buyerPhone: validacao.data.buyerPhone,
      buyerEmail: validacao.data.buyerEmail || undefined,
    })

    // Libera imediatamente a vaga da fila (não fica ocupada nos 5 min de pagamento!)
    await finalizarPermissaoPreCompra({
      raffleId: rifa.id,
      entryId: claimedEntryId,
      success: true,
      orderId: order.id,
    })

    return res.status(201).json({
      message: 'Pré-compra registrada! Efetue o pagamento em até 5 minutos para confirmar sua cota.',
      order,
    })
  } catch (erro) {
    const mensagem =
      erro instanceof Error ? erro.message : 'Não foi possível registrar sua pré-compra.'

    // Em qualquer falha durante a criação da pré-compra, libera imediatamente a vaga
    await finalizarPermissaoPreCompra({
      raffleId: rifa.id,
      entryId: claimedEntryId,
      success: false,
      errorMessage: mensagem,
    })

    if (!mensagem.includes('já foram confirmadas')) {
      void registrarAlertaCapacidade({
        severity: 'WARNING',
        category: 'QUEUE_ERROR',
        raffleId: rifa.id,
        message: `Falha durante criação de pré-compra (vaga liberada automaticamente): ${mensagem}`,
      })
    }

    return res.status(400).json({ error: mensagem })
  }
}
