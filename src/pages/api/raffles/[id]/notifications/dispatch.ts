import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth/next'
import { authOptions } from '@/server/auth'
import { prisma } from '@/server/db'
import { processarFilaEmailsPendentes } from '@/server/services/notificationService'

/**
 * Endpoint POST /api/raffles/[id]/notifications/dispatch
 * Permite ao organizador disparar manualmente os avisos por e-mail agendados
 * de sua rifa (vencidos ou antecipados quando forceAllPending = true).
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', ['POST'])
    return res.status(405).json({ error: 'Método não permitido.' })
  }

  const session = await getServerSession(req, res, authOptions)
  if (!session?.user?.id) {
    return res.status(401).json({ error: 'Autenticação necessária.' })
  }

  const raffleId = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id
  if (!raffleId) {
    return res.status(400).json({ error: 'ID da rifa ausente.' })
  }

  const rifa = await prisma.raffle.findUnique({
    where: { id: raffleId },
    select: { id: true, ownerId: true },
  })

  if (!rifa) {
    return res.status(404).json({ error: 'Rifa não encontrada.' })
  }

  if (rifa.ownerId !== session.user.id) {
    return res.status(403).json({ error: 'Sem permissão para disparar avisos desta rifa.' })
  }

  const forceAllPending = Boolean(req.body?.forceAllPending)

  try {
    const resumo = await processarFilaEmailsPendentes({
      raffleId: rifa.id,
      forceAllPending,
    })

    return res.status(200).json({
      message:
        resumo.enviados > 0
          ? `${resumo.enviados} e-mail(s) enviado(s) com sucesso!`
          : 'Nenhum e-mail pendente para disparo no momento.',
      ...resumo,
    })
  } catch (erro) {
    console.error('[notifications/dispatch] Erro:', erro)
    return res.status(500).json({ error: 'Erro ao disparar notificações.' })
  }
}
