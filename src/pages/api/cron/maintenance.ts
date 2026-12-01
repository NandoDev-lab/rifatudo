import type { NextApiRequest, NextApiResponse } from 'next'
import { executarManutencaoCapacidade } from '@/server/services/queueService'

/**
 * Endpoint GET/POST /api/cron/maintenance
 * Rotina centralizada e econômica de manutenção:
 * - Expira pré-compras vencidas (> 5 min) de todas as rifas sem depender de visitantes na cartela;
 * - Expira permissões de fila vencidas (TTL) e promove próximos compradores em ordem FIFO;
 * - Remove registros históricos finalizados da fila com mais de 7 dias.
 * Protegido pelo segredo CRON_SECRET (via cabeçalho x-cron-secret ou Authorization Bearer).
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== 'POST' && req.method !== 'GET') {
    res.setHeader('Allow', ['GET', 'POST'])
    return res.status(405).json({ error: 'Método não permitido.' })
  }

  const segredoConfigurado = process.env.CRON_SECRET
  const headerCron = req.headers['x-cron-secret']
  const authHeader = req.headers.authorization
  const tokenBearer = authHeader?.startsWith('Bearer ')
    ? authHeader.slice(7)
    : undefined

  if (
    !segredoConfigurado ||
    (headerCron !== segredoConfigurado && tokenBearer !== segredoConfigurado)
  ) {
    return res.status(401).json({ error: 'Chave de execução do cron inválida.' })
  }

  try {
    const resumo = await executarManutencaoCapacidade()
    return res.status(200).json({
      message: 'Manutenção de capacidade, filas e expirações concluída.',
      ...resumo,
    })
  } catch (erro) {
    console.error('[api/cron/maintenance] Erro na manutenção:', erro)
    return res.status(500).json({ error: 'Erro interno ao executar manutenção.' })
  }
}
