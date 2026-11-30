import type { NextApiRequest, NextApiResponse } from 'next'
import { processarFilaEmailsPendentes } from '@/server/services/notificationService'

/**
 * Endpoint GET/POST /api/cron/notifications
 * Processa de forma idempotente todos os avisos por e-mail agendados cuja data
 * prevista do sorteio já chegou (scheduledFor <= agora).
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
    const resumo = await processarFilaEmailsPendentes()
    return res.status(200).json({
      message: 'Fila de notificações por e-mail processada.',
      ...resumo,
    })
  } catch (erro) {
    console.error('[api/cron/notifications] Erro ao processar fila:', erro)
    return res.status(500).json({ error: 'Erro interno ao processar fila de e-mails.' })
  }
}
