import crypto from 'node:crypto'
import type { NextApiRequest, NextApiResponse } from 'next'
import { z } from 'zod'
import { prisma } from '@/server/db'
import {
  enviarEmailSmtp,
  montarLayoutEmailHtml,
} from '@/server/providers/emailProvider'

const esquemaEsqueciSenha = z.object({
  email: z.string().trim().email('Informe um endereço de e-mail válido.'),
})

// Prazo de validade do link de redefinição: 30 minutos
const RESET_TTL_MS = 30 * 60 * 1000

/**
 * Endpoint POST /api/auth/forgot-password
 * Gera um token criptográfico de uso único (salvo apenas como hash SHA-256 no banco)
 * e envia o link de redefinição de senha por e-mail.
 * Sempre responde 200 com mensagem genérica para evitar enumeração de contas.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', ['POST'])
    return res.status(405).json({ error: 'Método não permitido.' })
  }

  const validacao = esquemaEsqueciSenha.safeParse(req.body)
  if (!validacao.success) {
    return res.status(400).json({
      error: validacao.error.issues[0]?.message || 'E-mail inválido.',
    })
  }

  const emailNormalizado = validacao.data.email.toLowerCase()

  try {
    const usuario = await prisma.user.findUnique({
      where: { email: emailNormalizado },
      select: { id: true, name: true, email: true },
    })

    if (usuario) {
      const tokenPuro = crypto.randomBytes(32).toString('hex')
      const tokenHash = crypto
        .createHash('sha256')
        .update(tokenPuro)
        .digest('hex')
      const expiresAt = new Date(Date.now() + RESET_TTL_MS)

      // Invalida tokens anteriores ainda abertos deste mesmo usuário e cria o novo
      await prisma.$transaction(async (tx) => {
        await tx.passwordResetToken.updateMany({
          where: { userId: usuario.id, usedAt: null },
          data: { usedAt: new Date() },
        })

        await tx.passwordResetToken.create({
          data: {
            userId: usuario.id,
            tokenHash,
            expiresAt,
          },
        })
      })

      const baseUrl =
        process.env.NEXTAUTH_URL?.replace(/\/+$/, '') || 'http://localhost:3000'
      const linkReset = `${baseUrl}/reset-password?token=${tokenPuro}`

      const html = montarLayoutEmailHtml({
        titulo: 'Redefinição de senha',
        subtitulo: 'Recebemos uma solicitação para alterar sua senha no RifaTudo',
        corpoHtml: `
          <p>Olá, <strong>${usuario.name}</strong>!</p>
          <p>Clique no botão abaixo para cadastrar uma nova senha na sua conta. Este link é válido por <strong>30 minutos</strong> e só pode ser utilizado uma única vez.</p>
          <p style="font-size:13px;color:#766f91;">Se você não solicitou a alteração, basta ignorar este e-mail — sua senha atual continuará segura.</p>
        `,
        botaoTexto: 'Criar nova senha',
        botaoUrl: linkReset,
      })

      await enviarEmailSmtp({
        to: usuario.email,
        subject: 'Redefinição de senha — RifaTudo',
        html,
      })
    }

    return res.status(200).json({
      message:
        'Se o e-mail estiver cadastrado, enviamos um link de redefinição válido por 30 minutos.',
    })
  } catch (erro) {
    console.error('[forgot-password] Erro ao gerar link de redefinição:', erro)
    return res.status(500).json({
      error: 'Erro interno ao processar solicitação. Tente novamente.',
    })
  }
}
