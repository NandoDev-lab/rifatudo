import crypto from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'

const COOKIE_SESSAO_FILA = 'rt_qsid'
const COOKIE_MAX_AGE_SEGUNDOS = 60 * 60 * 24 * 7 // 7 dias

function obterSegredoAssinatura(): string {
  return (
    process.env.QUEUE_SESSION_SECRET ||
    process.env.NEXTAUTH_SECRET ||
    'rifatudo-dev-queue-session-secret'
  )
}

function assinarValor(valor: string): string {
  return crypto
    .createHmac('sha256', obterSegredoAssinatura())
    .update(valor)
    .digest('base64url')
}

function verificarValorAssinado(cookieBruto: string): string | null {
  const partes = cookieBruto.split('.')
  if (partes.length !== 2) return null
  const [id, assinatura] = partes
  if (!id || id.length < 12 || id.length > 80 || !assinatura) return null

  const esperada = assinarValor(id)
  const bufRecebida = Buffer.from(assinatura)
  const bufEsperada = Buffer.from(esperada)
  if (bufRecebida.length !== bufEsperada.length) return null
  if (!crypto.timingSafeEqual(bufRecebida, bufEsperada)) return null
  return id
}

function extrairCookie(req: IncomingMessage, nome: string): string | null {
  const headerCookie = req.headers.cookie
  if (!headerCookie) return null

  const pares = headerCookie.split(';')
  for (const par of pares) {
    const idx = par.indexOf('=')
    if (idx <= 0) continue
    const chave = par.slice(0, idx).trim()
    if (chave === nome) {
      return decodeURIComponent(par.slice(idx + 1).trim())
    }
  }
  return null
}

/**
 * Extrai um endereço IP aproximado apenas como metadado auxiliar de telemetria
 * (nunca usado como identificador exclusivo de compradores em redes compartilhadas).
 */
export function extrairIpRequisicao(req: IncomingMessage): string {
  const forwarded = req.headers['x-forwarded-for']
  if (typeof forwarded === 'string' && forwarded.trim().length > 0) {
    return forwarded.split(',')[0].trim()
  }
  return req.socket?.remoteAddress || 'local'
}

/**
 * Gera um hash curto de fingerprint auxiliar (IP + User-Agent) para detecção de abusos.
 */
export function gerarFingerprintAuxiliar(req: IncomingMessage): string {
  const ip = extrairIpRequisicao(req)
  const ua = String(req.headers['user-agent'] || '').slice(0, 180)
  return crypto
    .createHash('sha256')
    .update(`${ip}|${ua}`)
    .digest('hex')
    .slice(0, 24)
}

/**
 * Obtém ou cria uma sessão de fila estável e assinada via cookie HttpOnly (rt_qsid).
 * - Não depende do endereço IP: vários compradores no mesmo Wi-Fi recebem sessões distintas.
 * - Atualizar a página (F5) mantém o mesmo sessionId, impedindo duplicação de posição na fila.
 */
export function obterOuCriarSessaoFila(
  req: IncomingMessage,
  res?: ServerResponse
): { sessionId: string; isNew: boolean } {
  const bruto = extrairCookie(req, COOKIE_SESSAO_FILA)
  if (bruto) {
    const valido = verificarValorAssinado(bruto)
    if (valido) {
      return { sessionId: valido, isNew: false }
    }
  }

  // Gera novo identificador criptográfico de sessão e grava cookie HttpOnly assinado
  const novoId = `qs_${crypto.randomBytes(16).toString('base64url')}`
  const assinado = `${novoId}.${assinarValor(novoId)}`

  if (res && !res.headersSent) {
    const seguro = process.env.NODE_ENV === 'production' ? '; Secure' : ''
    const cookieHeader = `${COOKIE_SESSAO_FILA}=${encodeURIComponent(
      assinado
    )}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${COOKIE_MAX_AGE_SEGUNDOS}${seguro}`

    const existentes = res.getHeader('Set-Cookie')
    if (Array.isArray(existentes)) {
      res.setHeader('Set-Cookie', [...existentes, cookieHeader])
    } else if (typeof existentes === 'string') {
      res.setHeader('Set-Cookie', [existentes, cookieHeader])
    } else {
      res.setHeader('Set-Cookie', cookieHeader)
    }
  }

  return { sessionId: novoId, isNew: true }
}

/**
 * Lê apenas uma sessão de fila já existente (sem criar cookie novo).
 */
export function lerSessaoFilaExistente(req: IncomingMessage): string | null {
  const bruto = extrairCookie(req, COOKIE_SESSAO_FILA)
  if (!bruto) return null
  return verificarValorAssinado(bruto)
}
