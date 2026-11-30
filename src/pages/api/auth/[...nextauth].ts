import NextAuth from 'next-auth'
import { authOptions } from '@/server/auth'

/**
 * Rota oficial do Auth.js / NextAuth para login, logout, sessão e CSRF.
 */
export default NextAuth(authOptions)
