// =============================================================================
// Telemetria leve em memória e Rate Limiting deslizante (sem custo extra no BD)
// Mantém estimativa de visitantes simultâneos e proteção contra rajadas abusivas.
// =============================================================================

const VISITOR_TTL_MS = 60 * 1000 // Considera visitante ativo nos últimos 60 segundos
const MAX_TRACKED_VISITORS = 25000 // Teto de memória para evitar crescimento ilimitado
const MAX_RATE_KEYS = 25000

interface JanelaRateLimit {
  timestamps: number[]
}

interface EstadoTelemetriaGlobal {
  visitantesAtivos: Map<string, number>
  rateLimits: Map<string, JanelaRateLimit>
  bloqueiosRecentes: number[] // Timestamps dos últimos bloqueios 429
  ultimaLimpezaMs: number
}

const globalRef = globalThis as unknown as {
  __rifatudoTelemetria?: EstadoTelemetriaGlobal
}

function obterEstado(): EstadoTelemetriaGlobal {
  if (!globalRef.__rifatudoTelemetria) {
    globalRef.__rifatudoTelemetria = {
      visitantesAtivos: new Map(),
      rateLimits: new Map(),
      bloqueiosRecentes: [],
      ultimaLimpezaMs: Date.now(),
    }
  }
  return globalRef.__rifatudoTelemetria
}

function limparSeNecessario(agora: number): void {
  const estado = obterEstado()
  if (agora - estado.ultimaLimpezaMs < 15000) return
  estado.ultimaLimpezaMs = agora

  const corteVisitante = agora - VISITOR_TTL_MS
  for (const [chave, ultimoAcesso] of estado.visitantesAtivos.entries()) {
    if (ultimoAcesso < corteVisitante) {
      estado.visitantesAtivos.delete(chave)
    }
  }

  const corteRate = agora - 120000
  for (const [chave, janela] of estado.rateLimits.entries()) {
    janela.timestamps = janela.timestamps.filter((t) => t > corteRate)
    if (janela.timestamps.length === 0) {
      estado.rateLimits.delete(chave)
    }
  }

  estado.bloqueiosRecentes = estado.bloqueiosRecentes.filter(
    (t) => t > agora - 5 * 60 * 1000
  )
}

/**
 * Registra de forma passiva um visitante navegando na plataforma (zero escrita no banco).
 */
export function registrarVisitanteAtivo(visitorKey: string): void {
  if (!visitorKey) return
  const agora = Date.now()
  limparSeNecessario(agora)
  const estado = obterEstado()

  if (
    !estado.visitantesAtivos.has(visitorKey) &&
    estado.visitantesAtivos.size >= MAX_TRACKED_VISITORS
  ) {
    // Remove o item mais antigo do Map para preservar memória
    const primeiro = estado.visitantesAtivos.keys().next().value
    if (primeiro) estado.visitantesAtivos.delete(primeiro)
  }

  estado.visitantesAtivos.set(visitorKey, agora)
}

/**
 * Retorna a quantidade estimada de visitantes simultâneos navegando nos últimos 60s.
 */
export function contarVisitantesSimultaneosEstimados(): number {
  const agora = Date.now()
  const corte = agora - VISITOR_TTL_MS
  const estado = obterEstado()
  let ativos = 0
  for (const [chave, ultimoAcesso] of estado.visitantesAtivos.entries()) {
    if (ultimoAcesso >= corte) {
      ativos += 1
    } else {
      estado.visitantesAtivos.delete(chave)
    }
  }
  return ativos
}

/**
 * Aplica limitação de frequência em janela deslizante (sliding window).
 * Retorna { allowed: true } ou { allowed: false, retryAfterSeconds, isSpike }.
 */
export function verificarRateLimit({
  key,
  maxRequests,
  windowMs,
}: {
  key: string
  maxRequests: number
  windowMs: number
}): {
  allowed: boolean
  remaining: number
  retryAfterSeconds: number
  recentBlocksLast5Min: number
} {
  const agora = Date.now()
  limparSeNecessario(agora)
  const estado = obterEstado()

  let janela = estado.rateLimits.get(key)
  if (!janela) {
    if (estado.rateLimits.size >= MAX_RATE_KEYS) {
      const primeiro = estado.rateLimits.keys().next().value
      if (primeiro) estado.rateLimits.delete(primeiro)
    }
    janela = { timestamps: [] }
    estado.rateLimits.set(key, janela)
  }

  const corte = agora - windowMs
  janela.timestamps = janela.timestamps.filter((t) => t > corte)

  if (janela.timestamps.length >= maxRequests) {
    const maisAntigo = janela.timestamps[0] ?? agora
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((maisAntigo + windowMs - agora) / 1000)
    )
    estado.bloqueiosRecentes.push(agora)
    estado.bloqueiosRecentes = estado.bloqueiosRecentes.filter(
      (t) => t > agora - 5 * 60 * 1000
    )
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds,
      recentBlocksLast5Min: estado.bloqueiosRecentes.length,
    }
  }

  janela.timestamps.push(agora)
  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - janela.timestamps.length),
    retryAfterSeconds: 0,
    recentBlocksLast5Min: estado.bloqueiosRecentes.length,
  }
}

/**
 * Quantidade de requisições bloqueadas por excesso de frequência nos últimos 5 minutos.
 */
export function contarBloqueiosRateLimitRecentes(): number {
  const agora = Date.now()
  const estado = obterEstado()
  estado.bloqueiosRecentes = estado.bloqueiosRecentes.filter(
    (t) => t > agora - 5 * 60 * 1000
  )
  return estado.bloqueiosRecentes.length
}

/**
 * Reseta contadores de rate limit em memória (utilizado apenas em testes automatizados).
 */
export function limparRateLimitsEmMemoria(): void {
  const estado = obterEstado()
  estado.rateLimits.clear()
  estado.bloqueiosRecentes = []
}
