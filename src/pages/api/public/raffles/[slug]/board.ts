import type { NextApiRequest, NextApiResponse } from 'next'
import { prisma } from '@/server/db'
import { obterCartelaPublica } from '@/server/services/orderService'

/**
 * Endpoint GET /api/public/raffles/[slug]/board
 * Atualiza expirações de 5 minutos e retorna o estado atual de cada cota
 * (disponível, em pré-compra com quantidade de interessados, ou paga com comprador definitivo).
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', ['GET'])
    return res.status(405).json({ error: 'Método não permitido.' })
  }

  // Desabilita cache HTTP para garantir que expirações de 5 minutos reflitam imediatamente na tela
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate')
  res.setHeader('Pragma', 'no-cache')

  const slug = Array.isArray(req.query.slug) ? req.query.slug[0] : req.query.slug
  if (!slug) {
    return res.status(400).json({ error: 'Slug da rifa não informado.' })
  }

  try {
    const rifa = await prisma.raffle.findUnique({
      where: { slug },
      select: { id: true, status: true },
    })

    if (!rifa || rifa.status === 'DRAFT') {
      return res.status(404).json({ error: 'Rifa não encontrada.' })
    }

    const tickets = await obterCartelaPublica(rifa.id)
    return res.status(200).json({
      tickets,
      serverTime: new Date().toISOString(),
    })
  } catch (erro) {
    console.error('[api/public/raffles/board] Erro ao carregar cartela:', erro)
    return res.status(500).json({ error: 'Erro interno ao atualizar a cartela.' })
  }
}
