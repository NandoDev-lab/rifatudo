import { PrismaClient } from '@prisma/client'

// Armazena o PrismaClient no escopo global em desenvolvimento para evitar
// esgotamento de conexões durante o Fast Refresh do Next.js
const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

/**
 * Instância singleton do Prisma Client para acesso ao PostgreSQL.
 */
export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
  })

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma
}
