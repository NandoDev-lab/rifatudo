import type { NextAuthOptions } from 'next-auth'
import CredentialsProvider from 'next-auth/providers/credentials'
import bcrypt from 'bcryptjs'
import { z } from 'zod'
import { prisma } from '@/server/db'

// Esquema de validação das credenciais de login recebidas no servidor
const esquemaLogin = z.object({
  email: z.string().trim().email('E-mail inválido.'),
  password: z.string().min(6, 'A senha deve ter pelo menos 6 caracteres.'),
})

/**
 * Configuração central do Auth.js / NextAuth (compatível com Pages Router).
 * Utiliza sessão JWT assinada e provedor de credenciais validado contra PostgreSQL.
 */
export const authOptions: NextAuthOptions = {
  session: {
    strategy: 'jwt',
    maxAge: 30 * 24 * 60 * 60, // 30 dias
  },
  pages: {
    signIn: '/login',
  },
  providers: [
    CredentialsProvider({
      name: 'Credenciais',
      credentials: {
        email: { label: 'E-mail', type: 'email' },
        password: { label: 'Senha', type: 'password' },
      },
      async authorize(credentials) {
        const validacao = esquemaLogin.safeParse(credentials)
        if (!validacao.success) {
          return null
        }

        const emailNormalizado = validacao.data.email.toLowerCase()
        const usuario = await prisma.user.findUnique({
          where: { email: emailNormalizado },
        })

        if (!usuario) {
          return null
        }

        // Compara a senha informada com o hash salvo no banco de forma segura
        const senhaValida = await bcrypt.compare(
          validacao.data.password,
          usuario.passwordHash
        )

        if (!senhaValida) {
          return null
        }

        return {
          id: usuario.id,
          name: usuario.name,
          email: usuario.email,
        }
      },
    }),
  ],
  callbacks: {
    // Inclui o ID do usuário no token JWT no momento do login
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id
      }
      return token
    },
    // Expõe o ID do usuário no objeto de sessão acessível no servidor e no cliente
    async session({ session, token }) {
      if (session.user && token.id) {
        session.user.id = token.id
      }
      return session
    },
  },
}
