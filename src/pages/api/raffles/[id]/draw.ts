import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth/next'
import { authOptions } from '@/server/auth'
import { executarSorteioRifa } from '@/server/services/drawService'

/**
 * Endpoint POST /api/raffles/[id]/draw
 * Restrito ao dono da rifa: executa o sorteio criptográfico no servidor,
 * grava a auditoria SHA-256, notifica os participantes por e-mail e retorna
 * o ganhador + lista de participantes para a animação da roleta no navegador.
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
    return res.status(400).json({ error: 'Identificador da rifa não informado.' })
  }

  try {
    const draw = await executarSorteioRifa({
      ownerId: session.user.id,
      raffleId,
    })

    return res.status(200).json({
      message: 'Sorteio oficial realizado com sucesso!',
      draw,
    })
  } catch (erro) {
    const mensagem =
      erro instanceof Error ? erro.message : 'Erro ao executar o sorteio.'

    const status = mensagem.includes('Somente o organizador')
      ? 403
      : mensagem.includes('já foi realizado')
      ? 409
      : mensagem.includes('não encontrada')
      ? 404
      : 400

    return res.status(status).json({ error: mensagem })
  }
}
