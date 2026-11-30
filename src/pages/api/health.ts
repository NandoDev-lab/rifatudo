import type { NextApiRequest, NextApiResponse } from 'next'
import { prisma } from '@/server/db'

/**
 * Endpoint GET /api/health
 * Verifica a saúde da aplicação e testa a conexão ativa com o PostgreSQL.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', ['GET'])
    return res.status(405).json({ status: 'error', message: 'Método não permitido.' })
  }

  try {
    await prisma.$queryRaw`SELECT 1`
    return res.status(200).json({
      status: 'ok',
      service: 'rifatudo',
      database: 'connected',
      timestamp: new Date().toISOString(),
    })
  } catch (erro) {
    console.error('[health] Falha ao conectar no PostgreSQL:', erro)
    return res.status(503).json({
      status: 'error',
      service: 'rifatudo',
      database: 'disconnected',
    })
  }
}
