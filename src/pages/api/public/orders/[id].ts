import type { NextApiRequest, NextApiResponse } from 'next'
import { prisma } from '@/server/db'
import { sincronizarExpiracoesRifa } from '@/server/services/orderService'

/**
 * Endpoint GET /api/public/orders/[id]
 * Consulta o status em tempo real de um pedido de pré-compra (PENDING, PAID, EXPIRED, SUPERSEDED)
 * após sincronizar automaticamente o prazo de 5 minutos da rifa.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', ['GET'])
    return res.status(405).json({ error: 'Método não permitido.' })
  }

  // Evita cache de status de pedido durante contagem regressiva de 5 minutos
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate')

  const orderId = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id
  if (!orderId) {
    return res.status(400).json({ error: 'ID do pedido não informado.' })
  }

  try {
    const pedidoBase = await prisma.order.findUnique({
      where: { id: orderId },
      select: { id: true, raffleId: true },
    })

    if (!pedidoBase) {
      return res.status(404).json({ error: 'Pedido não encontrado.' })
    }

    await sincronizarExpiracoesRifa(pedidoBase.raffleId)

    const pedido = await prisma.order.findUnique({
      where: { id: orderId },
      include: {
        raffle: {
          select: {
            slug: true,
            title: true,
            paymentMode: true,
            manualPixKey: true,
          },
        },
        orderTickets: {
          include: {
            ticket: {
              select: { code: true, status: true },
            },
          },
        },
      },
    })

    if (!pedido) {
      return res.status(404).json({ error: 'Pedido não encontrado.' })
    }

    const restanteMs = Math.max(0, pedido.expiresAt.getTime() - Date.now())

    return res.status(200).json({
      order: {
        id: pedido.id,
        status: pedido.status,
        buyerName: pedido.buyerName,
        buyerPhone: pedido.buyerPhone,
        buyerEmail: pedido.buyerEmail,
        totalAmount: Number(pedido.totalAmount),
        expiresAt: pedido.expiresAt.toISOString(),
        remainingSeconds: Math.ceil(restanteMs / 1000),
        codes: pedido.orderTickets.map((link) => link.ticket.code),
        raffle: pedido.raffle,
      },
    })
  } catch (erro) {
    console.error('[api/public/orders] Erro ao consultar pedido:', erro)
    return res.status(500).json({ error: 'Erro interno ao consultar pedido.' })
  }
}
