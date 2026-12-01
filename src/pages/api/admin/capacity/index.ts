import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth/next'
import { authOptions } from '@/server/auth'
import { usuarioEhAdmin } from '@/server/authAdmin'
import {
  executarManutencaoCapacidade,
  obterPainelMonitoramentoAdmin,
} from '@/server/services/queueService'

/**
 * Endpoint GET/POST /api/admin/capacity
 * Restrito ao administrador da plataforma.
 * - GET: retorna visão geral, métricas por rifa, utilização global, alertas e saúde do banco.
 * - POST: aciona manualmente a rotina de expiração, promoção e limpeza de registros antigos.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', ['GET', 'POST'])
    return res.status(405).json({ error: 'Método não permitido.' })
  }

  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate')

  const session = await getServerSession(req, res, authOptions)
  if (!session?.user?.id) {
    return res.status(401).json({ error: 'Autenticação necessária.' })
  }

  const ehAdmin = await usuarioEhAdmin(session.user.id, session.user.email)
  if (!ehAdmin) {
    return res.status(403).json({
      error: 'Acesso restrito ao administrador da plataforma.',
    })
  }

  try {
    if (req.method === 'POST') {
      const manutencao = await executarManutencaoCapacidade()
      const snapshot = await obterPainelMonitoramentoAdmin()
      return res.status(200).json({
        message: 'Manutenção e limpeza executadas com sucesso.',
        maintenance: manutencao,
        ...snapshot,
      })
    }

    const snapshot = await obterPainelMonitoramentoAdmin()
    return res.status(200).json(snapshot)
  } catch (erro) {
    console.error('[api/admin/capacity] Erro:', erro)
    return res.status(500).json({
      error: 'Erro interno ao carregar métricas de capacidade.',
    })
  }
}
