import type { DefaultSession } from 'next-auth'

/**
 * Extensão de tipagem do NextAuth para incluir o ID e o papel administrativo
 * tanto na sessão (Session) quanto no token JWT.
 */
declare module 'next-auth' {
  interface Session {
    user: {
      id: string
      role?: 'USER' | 'ADMIN'
      isAdmin?: boolean
    } & DefaultSession['user']
  }

  interface User {
    role?: 'USER' | 'ADMIN'
    isAdmin?: boolean
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    id?: string
    role?: 'USER' | 'ADMIN'
    isAdmin?: boolean
  }
}
