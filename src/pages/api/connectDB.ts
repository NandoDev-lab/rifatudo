import type { NextApiRequest, NextApiResponse } from 'next'

// Resposta padrão do endpoint de verificação temporário
type RespostaStatus = {
  msg: string
}

/**
 * Endpoint temporário legado — será substituído pelas rotas reais com Prisma na Fase 1.
 */
export default function handler(
  _req: NextApiRequest,
  res: NextApiResponse<RespostaStatus>
) {
  res.status(200).json({ msg: 'API RifaTudo ativa' })
}
