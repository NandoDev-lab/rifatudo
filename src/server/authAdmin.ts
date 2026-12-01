import { UserRole } from '@prisma/client'
import { prisma } from '@/server/db'

/**
 * Retorna a lista normalizada de e-mails com permissão administrativa
 * configurados na variável de ambiente ADMIN_EMAILS (separados por vírgula).
 */
export function obterEmailsAdminConfigurados(): string[] {
  const bruto = process.env.ADMIN_EMAILS || ''
  return bruto
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean)
}

/**
 * Verifica se um e-mail consta na lista ADMIN_EMAILS do ambiente.
 */
export function emailEhAdminPorAmbiente(email?: string | null): boolean {
  if (!email) return false
  const lista = obterEmailsAdminConfigurados()
  return lista.includes(email.trim().toLowerCase())
}

/**
 * Valida no PostgreSQL (ou via ADMIN_EMAILS) se o usuário autenticado possui
 * permissão de administrador da plataforma.
 */
export async function usuarioEhAdmin(
  userId: string,
  emailFallback?: string | null
): Promise<boolean> {
  if (emailEhAdminPorAmbiente(emailFallback)) {
    return true
  }

  const usuario = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true, email: true },
  })

  if (!usuario) return false
  if (usuario.role === UserRole.ADMIN) return true
  return emailEhAdminPorAmbiente(usuario.email)
}
