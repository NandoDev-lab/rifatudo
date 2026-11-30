import type { NextApiRequest, NextApiResponse } from 'next'
import bcrypt from 'bcryptjs'
import { z } from 'zod'
import { prisma } from '@/server/db'

// Esquema de validação dos dados de cadastro de um novo organizador
const esquemaCadastro = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Informe seu nome completo (mínimo de 2 caracteres).')
    .max(100, 'Nome muito longo.'),
  email: z.string().trim().email('Informe um e-mail válido.'),
  phone: z
    .string()
    .trim()
    .max(25, 'Telefone inválido.')
    .optional()
    .or(z.literal('')),
  password: z
    .string()
    .min(6, 'A senha deve ter pelo menos 6 caracteres.')
    .max(72, 'A senha deve ter no máximo 72 caracteres.'),
})

/**
 * Endpoint POST /api/auth/register
 * Valida os dados, verifica duplicidade de e-mail, gera o hash da senha
 * e persiste o novo usuário no banco PostgreSQL.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', ['POST'])
    return res.status(405).json({ error: 'Método não permitido.' })
  }

  const validacao = esquemaCadastro.safeParse(req.body)
  if (!validacao.success) {
    const primeiroErro =
      validacao.error.issues[0]?.message || 'Dados de cadastro inválidos.'
    return res.status(400).json({ error: primeiroErro })
  }

  const { name, email, phone, password } = validacao.data
  const emailNormalizado = email.toLowerCase()

  try {
    // Impede criação de contas duplicadas com o mesmo e-mail
    const existente = await prisma.user.findUnique({
      where: { email: emailNormalizado },
      select: { id: true },
    })

    if (existente) {
      return res.status(409).json({
        error: 'Já existe uma conta cadastrada com este e-mail.',
      })
    }

    // Gera o hash seguro da senha com custo 12 antes de salvar
    const passwordHash = await bcrypt.hash(password, 12)

    const usuario = await prisma.user.create({
      data: {
        name,
        email: emailNormalizado,
        phone: phone || null,
        passwordHash,
      },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        createdAt: true,
      },
    })

    return res.status(201).json({
      message: 'Conta criada com sucesso!',
      user: usuario,
    })
  } catch (erro) {
    console.error('[register] Erro ao cadastrar usuário:', erro)
    return res.status(500).json({
      error: 'Erro interno ao criar conta. Tente novamente em instantes.',
    })
  }
}
