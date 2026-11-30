import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth/next'
import { z } from 'zod'
import { authOptions } from '@/server/auth'
import { salvarImagemLocal } from '@/server/storage'

// Aumenta o limite do body parser desta rota para suportar imagens em base64 (até ~4 MB)
export const config = {
  api: {
    bodyParser: {
      sizeLimit: '6mb',
    },
  },
}

const esquemaUpload = z.object({
  mimeType: z.string().min(1, 'Tipo de arquivo obrigatório.'),
  dataBase64: z.string().min(10, 'Conteúdo da imagem inválido.'),
})

/**
 * Endpoint POST /api/uploads/prize
 * Recebe a imagem do prêmio enviada por um organizador autenticado,
 * valida tipo/tamanho e retorna a URL pública persistida.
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
    return res.status(401).json({ error: 'Autenticação necessária para enviar imagens.' })
  }

  const validacao = esquemaUpload.safeParse(req.body)
  if (!validacao.success) {
    return res.status(400).json({
      error: validacao.error.issues[0]?.message || 'Dados da imagem inválidos.',
    })
  }

  try {
    const resultado = await salvarImagemLocal({
      mimeType: validacao.data.mimeType,
      dataBase64: validacao.data.dataBase64,
      pasta: 'prizes',
    })

    return res.status(201).json({
      url: resultado.url,
      tamanhoBytes: resultado.tamanhoBytes,
    })
  } catch (erro) {
    const mensagem =
      erro instanceof Error ? erro.message : 'Erro ao salvar imagem do prêmio.'
    return res.status(400).json({ error: mensagem })
  }
}
