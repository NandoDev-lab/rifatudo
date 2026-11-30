import type { DefaultSession } from 'next-auth'

/**
 * Extensão de tipagem do NextAuth para incluir o ID do usuário
 * tanto na sessão (Session) quanto no token JWT.
 */
declare module 'next-auth' {
  interface Session {
    user: {
      id: string
    } & DefaultSession['user']
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    id?: string
  }
}
