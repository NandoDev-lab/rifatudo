import crypto from 'node:crypto'
import type { NextApiRequest, NextApiResponse } from 'next'
import bcrypt from 'bcryptjs'
import { z } from 'zod'
import { prisma } from '@/server/db'

const esquemaRedefinir = z.object({
  token: z.string().trim().min(20, 'Link de redefinição inválido.'),
  password: z
    .string()
    .min(6, 'A nova senha deve ter pelo menos 6 caracteres.')
    .max(72, 'A senha deve ter no máximo 72 caracteres.'),
})

/**
 * Endpoint POST /api/auth/reset-password
 * Valida o token (comparando hash SHA-256, validade e uso único),
 * atualiza o passwordHash do usuário e invalida o token atomicamente.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', ['POST'])
    return res.status(405).json({ error: 'Método não permitido.' })
  }

  const validacao = esquemaRedefinir.safeParse(req.body)
  if (!validacao.success) {
    return res.status(400).json({
      error: validacao.error.issues[0]?.message || 'Dados inválidos.',
    })
  }

  const tokenHash = crypto
    .createHash('sha256')
    .update(validacao.data.token)
    .digest('hex')

  try {
    const registro = await prisma.passwordResetToken.findUnique({
      where: { tokenHash },
    })

    if (!registro || registro.usedAt || registro.expiresAt <= new Date()) {
      return res.status(400).json({
        error: 'Este link de redefinição é inválido ou já expirou. Solicite um novo.',
      })
    }

    const novoHash = await bcrypt.hash(validacao.data.password, 12)

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: registro.userId },
        data: { passwordHash: novoHash },
      })

      await tx.passwordResetToken.update({
        where: { id: registro.id },
        data: { usedAt: new Date() },
      })
    })

    return res.status(200).json({
      message: 'Senha redefinida com sucesso! Agora você já pode fazer login.',
    })
  } catch (erro) {
    console.error('[reset-password] Erro ao redefinir senha:', erro)
    return res.status(500).json({
      error: 'Erro interno ao redefinir senha. Tente novamente.',
    })
  }
}
