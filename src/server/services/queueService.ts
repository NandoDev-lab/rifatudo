import crypto from 'node:crypto'
import { Prisma, QueueEntryStatus, RaffleStatus } from '@prisma/client'
import { prisma } from '@/server/db'
import { sincronizarTodasExpiracoesPendentes } from '@/server/services/orderService'
import {
  contarBloqueiosRateLimitRecentes,
  contarVisitantesSimultaneosEstimados,
} from '@/server/services/visitorTelemetry'

// =============================================================================
// Motor de Fila Inteligente e Controle de Capacidade — RifaTudo (PostgreSQL)
// - Fila individual por rifa em ordem estrita FIFO (sequenceNumber)
// - Limite global de segurança na plataforma (configurável em tempo real)
// - Controle atômico via pg_advisory_xact_lock (sem vagas duplicadas)
// - Tokens temporários de uso único com hash SHA-256 e TTL automático
// - Vaga liberada imediatamente após registro da pré-compra (não fica presa nos 5 min)
// =============================================================================

// Chave inteira fixa para pg_advisory_xact_lock (lock leve liberado no commit/rollback)
const ADVISORY_LOCK_KEY = 784210913
const CONFIG_ID = 'default'
const CONFIG_CACHE_TTL_MS = 5000
const ALERT_DEBOUNCE_MS = 60 * 1000
const QUEUE_RETENTION_DAYS = 7

export interface ConfiguracaoCapacidade {
  defaultRaffleLimit: number
  globalMaxConcurrent: number
  grantTtlSeconds: number
  waitingTtlSeconds: number
  updatedAt: string
}

export interface ResultadoEntradaFila {
  entryId: string
  status: 'ADMITTED' | 'WAITING'
  queueToken: string | null
  expiresAt: string | null
  position: number
  totalWaiting: number
  raffleLimit: number
  raffleActive: number
  globalLimit: number
  globalActive: number
  pollIntervalMs: number
  message: string
}

export interface ResultadoStatusFila {
  entryId: string
  status: QueueEntryStatus
  queueToken: string | null
  expiresAt: string | null
  position: number
  totalWaiting: number
  pollIntervalMs: number
  message: string
}

export class QueueCapacityError extends Error {
  public readonly statusCode: number
  public readonly code: string

  constructor(message: string, statusCode = 400, code = 'QUEUE_ERROR') {
    super(message)
    this.name = 'QueueCapacityError'
    this.statusCode = statusCode
    this.code = code
  }
}

interface CacheConfigGlobal {
  config: ConfiguracaoCapacidade | null
  fetchedAtMs: number
  alertDebounce: Map<string, number>
}

const globalQueueRef = globalThis as unknown as {
  __rifatudoQueueCache?: CacheConfigGlobal
}

function obterCacheGlobal(): CacheConfigGlobal {
  if (!globalQueueRef.__rifatudoQueueCache) {
    globalQueueRef.__rifatudoQueueCache = {
      config: null,
      fetchedAtMs: 0,
      alertDebounce: new Map(),
    }
  }
  return globalQueueRef.__rifatudoQueueCache
}

function lerInteiroEnv(nome: string, padrao: number, min: number, max: number): number {
  const bruto = process.env[nome]
  if (!bruto) return padrao
  const n = Number.parseInt(bruto, 10)
  if (!Number.isFinite(n)) return padrao
  return Math.min(max, Math.max(min, n))
}

function gerarTokenSeguro(): { rawToken: string; tokenHash: string } {
  const rawToken = `qt_${crypto.randomBytes(24).toString('base64url')}`
  const tokenHash = hashToken(rawToken)
  return { rawToken, tokenHash }
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex')
}

export function invalidarCacheConfiguracaoCapacidade(): void {
  const cache = obterCacheGlobal()
  cache.config = null
  cache.fetchedAtMs = 0
}

/**
 * Obtém a configuração global de capacidade (com cache curto de 5s).
 * Cria automaticamente o registro singleton a partir das variáveis de ambiente caso não exista.
 */
export async function obterConfiguracaoCapacidade(
  bypassCache = false
): Promise<ConfiguracaoCapacidade> {
  const cache = obterCacheGlobal()
  const agoraMs = Date.now()

  if (!bypassCache && cache.config && agoraMs - cache.fetchedAtMs < CONFIG_CACHE_TTL_MS) {
    return cache.config
  }

  const defaultRaffleLimit = lerInteiroEnv('CAPACITY_DEFAULT_RAFFLE_LIMIT', 100, 1, 5000)
  const globalMaxConcurrent = lerInteiroEnv('CAPACITY_GLOBAL_LIMIT', 500, 1, 20000)
  const grantTtlSeconds = lerInteiroEnv('CAPACITY_GRANT_TTL_SECONDS', 45, 10, 300)
  const waitingTtlSeconds = lerInteiroEnv('CAPACITY_WAITING_TTL_SECONDS', 90, 20, 600)

  const registro = await prisma.platformCapacityConfig.upsert({
    where: { id: CONFIG_ID },
    update: {},
    create: {
      id: CONFIG_ID,
      defaultRaffleLimit,
      globalMaxConcurrent,
      grantTtlSeconds,
      waitingTtlSeconds,
    },
  })

  const config: ConfiguracaoCapacidade = {
    defaultRaffleLimit: registro.defaultRaffleLimit,
    globalMaxConcurrent: registro.globalMaxConcurrent,
    grantTtlSeconds: registro.grantTtlSeconds,
    waitingTtlSeconds: registro.waitingTtlSeconds,
    updatedAt: registro.updatedAt.toISOString(),
  }

  cache.config = config
  cache.fetchedAtMs = agoraMs
  return config
}

/**
 * Atualiza a configuração global de capacidade (acessível apenas ao administrador).
 */
export async function atualizarConfiguracaoCapacidade(
  dados: {
    defaultRaffleLimit?: number
    globalMaxConcurrent?: number
    grantTtlSeconds?: number
    waitingTtlSeconds?: number
  },
  adminUserId?: string
): Promise<ConfiguracaoCapacidade> {
  const atual = await obterConfiguracaoCapacidade(true)

  const novoDefaultRaffle = dados.defaultRaffleLimit ?? atual.defaultRaffleLimit
  const novoGlobal = dados.globalMaxConcurrent ?? atual.globalMaxConcurrent
  const novoGrantTtl = dados.grantTtlSeconds ?? atual.grantTtlSeconds
  const novoWaitingTtl = dados.waitingTtlSeconds ?? atual.waitingTtlSeconds

  const registro = await prisma.platformCapacityConfig.upsert({
    where: { id: CONFIG_ID },
    update: {
      defaultRaffleLimit: novoDefaultRaffle,
      globalMaxConcurrent: novoGlobal,
      grantTtlSeconds: novoGrantTtl,
      waitingTtlSeconds: novoWaitingTtl,
      updatedById: adminUserId ?? null,
    },
    create: {
      id: CONFIG_ID,
      defaultRaffleLimit: novoDefaultRaffle,
      globalMaxConcurrent: novoGlobal,
      grantTtlSeconds: novoGrantTtl,
      waitingTtlSeconds: novoWaitingTtl,
      updatedById: adminUserId ?? null,
    },
  })

  invalidarCacheConfiguracaoCapacidade()

  // Ao ampliar limites, promove imediatamente compradores que já estavam esperando
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${ADVISORY_LOCK_KEY})`
    const agora = new Date()
    const cfg: ConfiguracaoCapacidade = {
      defaultRaffleLimit: registro.defaultRaffleLimit,
      globalMaxConcurrent: registro.globalMaxConcurrent,
      grantTtlSeconds: registro.grantTtlSeconds,
      waitingTtlSeconds: registro.waitingTtlSeconds,
      updatedAt: registro.updatedAt.toISOString(),
    }
    await expirarVagasNaTransacao(tx, agora, cfg)
    await promoverProximosNaTransacao(tx, agora, cfg)
  })

  return {
    defaultRaffleLimit: registro.defaultRaffleLimit,
    globalMaxConcurrent: registro.globalMaxConcurrent,
    grantTtlSeconds: registro.grantTtlSeconds,
    waitingTtlSeconds: registro.waitingTtlSeconds,
    updatedAt: registro.updatedAt.toISOString(),
  }
}

/**
 * Altera o limite individual de operações simultâneas de uma rifa específica
 * (null volta a herdar o limite padrão global).
 */
export async function atualizarLimiteIndividualRifa(
  raffleId: string,
  maxConcurrentOps: number | null
): Promise<{ raffleId: string; maxConcurrentOps: number | null }> {
  const atualizada = await prisma.raffle.update({
    where: { id: raffleId },
    data: { maxConcurrentOps },
    select: { id: true, maxConcurrentOps: true },
  })

  const config = await obterConfiguracaoCapacidade()
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${ADVISORY_LOCK_KEY})`
    const agora = new Date()
    await expirarVagasNaTransacao(tx, agora, config)
    await promoverProximosNaTransacao(tx, agora, config, raffleId)
  })

  return {
    raffleId: atualizada.id,
    maxConcurrentOps: atualizada.maxConcurrentOps,
  }
}

/**
 * Registra alerta operacional com debounce em memória para não gerar spam no banco.
 */
export async function registrarAlertaCapacidade(params: {
  severity: 'INFO' | 'WARNING' | 'CRITICAL'
  category:
    | 'RAFFLE_NEAR_LIMIT'
    | 'GLOBAL_NEAR_LIMIT'
    | 'RATE_LIMIT_SPIKE'
    | 'QUEUE_ERROR'
    | 'DB_ERROR'
  raffleId?: string | null
  message: string
  metadata?: Prisma.InputJsonValue
  debounceKey?: string
}): Promise<void> {
  const cache = obterCacheGlobal()
  const chave =
    params.debounceKey || `${params.category}:${params.raffleId || 'global'}`
  const agora = Date.now()
  const ultimo = cache.alertDebounce.get(chave) ?? 0
  if (agora - ultimo < ALERT_DEBOUNCE_MS) {
    return
  }
  cache.alertDebounce.set(chave, agora)

  try {
    await prisma.capacityAlertLog.create({
      data: {
        severity: params.severity,
        category: params.category,
        raffleId: params.raffleId ?? null,
        message: params.message,
        metadata: params.metadata,
      },
    })
  } catch (erro) {
    console.error('[queueService] Falha ao gravar alerta de capacidade:', erro)
  }
}

/**
 * Expira atomicamente:
 * 1. Permissões ADMITTED cujo TTL venceu (comprador abandonou antes de concluir).
 * 2. Entradas WAITING sem heartbeat recente (comprador fechou a página na fila).
 */
async function expirarVagasNaTransacao(
  tx: Prisma.TransactionClient,
  agora: Date,
  config: ConfiguracaoCapacidade
): Promise<{ admittedExpired: number; waitingExpired: number }> {
  const limiteHeartbeat = new Date(
    agora.getTime() - config.waitingTtlSeconds * 1000
  )

  const [resAdmitted, resWaiting] = await Promise.all([
    tx.purchaseQueueEntry.updateMany({
      where: {
        status: QueueEntryStatus.ADMITTED,
        expiresAt: { lte: agora },
      },
      data: {
        status: QueueEntryStatus.EXPIRED,
        tokenHash: null,
        releasedAt: agora,
      },
    }),
    tx.purchaseQueueEntry.updateMany({
      where: {
        status: QueueEntryStatus.WAITING,
        lastHeartbeatAt: { lte: limiteHeartbeat },
      },
      data: {
        status: QueueEntryStatus.EXPIRED,
        releasedAt: agora,
      },
    }),
  ])

  return {
    admittedExpired: resAdmitted.count,
    waitingExpired: resWaiting.count,
  }
}

/**
 * Promove atomicamente os próximos compradores em WAITING (ordem estrita FIFO por sequenceNumber),
 * respeitando simultaneamente o limite individual de cada rifa e o limite global de segurança.
 */
async function promoverProximosNaTransacao(
  tx: Prisma.TransactionClient,
  agora: Date,
  config: ConfiguracaoCapacidade,
  preferredRaffleId?: string
): Promise<number> {
  const ativosGlobal = await tx.purchaseQueueEntry.count({
    where: {
      status: QueueEntryStatus.ADMITTED,
      expiresAt: { gt: agora },
    },
  })

  let vagasGlobaisDisponiveis = Math.max(
    0,
    config.globalMaxConcurrent - ativosGlobal
  )
  if (vagasGlobaisDisponiveis === 0) {
    return 0
  }

  let totalPromovidos = 0
  const expiresAt = new Date(agora.getTime() + config.grantTtlSeconds * 1000)

  // Helper interno para promover até N candidatos de uma rifa específica em ordem FIFO
  const promoverDaRifa = async (raffleId: string): Promise<void> => {
    if (vagasGlobaisDisponiveis <= 0) return

    const rifa = await tx.raffle.findUnique({
      where: { id: raffleId },
      select: { id: true, status: true, maxConcurrentOps: true },
    })
    if (!rifa || rifa.status !== RaffleStatus.ACTIVE) return

    const limiteRifa = rifa.maxConcurrentOps ?? config.defaultRaffleLimit
    const ativosRifa = await tx.purchaseQueueEntry.count({
      where: {
        raffleId: rifa.id,
        status: QueueEntryStatus.ADMITTED,
        expiresAt: { gt: agora },
      },
    })

    const vagasRifa = Math.max(0, limiteRifa - ativosRifa)
    const qtdPromover = Math.min(vagasRifa, vagasGlobaisDisponiveis)
    if (qtdPromover <= 0) return

    const candidatos = await tx.purchaseQueueEntry.findMany({
      where: {
        raffleId: rifa.id,
        status: QueueEntryStatus.WAITING,
      },
      orderBy: { sequenceNumber: 'asc' },
      take: qtdPromover,
      select: { id: true },
    })

    if (candidatos.length === 0) return

    await tx.purchaseQueueEntry.updateMany({
      where: {
        id: { in: candidatos.map((c) => c.id) },
        status: QueueEntryStatus.WAITING,
      },
      data: {
        status: QueueEntryStatus.ADMITTED,
        admittedAt: agora,
        expiresAt,
        // Token será emitido de forma exclusiva quando esta sessão consultar o status
        tokenHash: null,
      },
    })

    vagasGlobaisDisponiveis -= candidatos.length
    totalPromovidos += candidatos.length
  }

  // 1. Se uma rifa acabou de liberar vaga, prioriza imediatamente o próximo daquela rifa
  if (preferredRaffleId) {
    await promoverDaRifa(preferredRaffleId)
  }

  // 2. Se ainda sobram vagas globais, promove rifas que tenham compradores aguardando em ordem FIFO
  if (vagasGlobaisDisponiveis > 0) {
    const rifasComEspera = await tx.purchaseQueueEntry.findMany({
      where: {
        status: QueueEntryStatus.WAITING,
        ...(preferredRaffleId ? { raffleId: { not: preferredRaffleId } } : {}),
      },
      orderBy: { sequenceNumber: 'asc' },
      distinct: ['raffleId'],
      take: 25,
      select: { raffleId: true },
    })

    for (const item of rifasComEspera) {
      if (vagasGlobaisDisponiveis <= 0) break
      await promoverDaRifa(item.raffleId)
    }
  }

  return totalPromovidos
}

/**
 * Calcula posição FIFO exata de uma entrada WAITING na sua rifa (1 = próximo a ser atendido).
 */
async function calcularPosicaoFilaNaTransacao(
  tx: Prisma.TransactionClient,
  raffleId: string,
  sequenceNumber: number
): Promise<{ position: number; totalWaiting: number }> {
  const [afrente, totalWaiting] = await Promise.all([
    tx.purchaseQueueEntry.count({
      where: {
        raffleId,
        status: QueueEntryStatus.WAITING,
        sequenceNumber: { lt: sequenceNumber },
      },
    }),
    tx.purchaseQueueEntry.count({
      where: {
        raffleId,
        status: QueueEntryStatus.WAITING,
      },
    }),
  ])

  return {
    position: afrente + 1,
    totalWaiting,
  }
}

/**
 * Intervalo recomendado de polling para o cliente (evita polling excessivo conforme tamanho da fila).
 */
function calcularIntervaloPolling(position: number): number {
  if (position <= 3) return 2000
  if (position <= 20) return 3000
  return 5000
}

/**
 * Entrada idempotente no controle de capacidade / fila de uma rifa específica.
 * - Mesma sessão atualizando a página (F5) ou clicando repetidamente mantém a MESMA entrada/posição.
 * - Respeita limite individual da rifa, ordem FIFO e limite global de segurança.
 */
export async function entrarNaFilaDeCompra({
  raffleId,
  sessionId,
  fingerprintHash,
}: {
  raffleId: string
  sessionId: string
  fingerprintHash?: string
}): Promise<ResultadoEntradaFila> {
  const config = await obterConfiguracaoCapacidade()
  const agora = new Date()

  let alertaRifa: {
    raffleId: string
    title: string
    ativos: number
    limite: number
  } | null = null
  let alertaGlobal: { ativos: number; limite: number } | null = null

  const resultado = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${ADVISORY_LOCK_KEY})`

    const rifa = await tx.raffle.findUnique({
      where: { id: raffleId },
      select: {
        id: true,
        title: true,
        status: true,
        maxConcurrentOps: true,
        peakQueueSize: true,
      },
    })

    if (!rifa || rifa.status !== RaffleStatus.ACTIVE) {
      throw new QueueCapacityError(
        'Esta rifa não está ativa para novas compras no momento.',
        404,
        'RAFFLE_INACTIVE'
      )
    }

    const limiteRifa = rifa.maxConcurrentOps ?? config.defaultRaffleLimit

    // 1. Limpa vagas expiradas (TTL) e espera abandonada antes de contabilizar capacidade
    await expirarVagasNaTransacao(tx, agora, config)

    // 2. Promove eventuais pessoas que já estavam esperando antes de avaliar novos entrantes (FIFO)
    await promoverProximosNaTransacao(tx, agora, config, rifa.id)

    // 3. Idempotência por sessão: verifica se esta sessão já possui entrada ativa nesta rifa
    const existente = await tx.purchaseQueueEntry.findFirst({
      where: {
        raffleId: rifa.id,
        sessionId,
        status: { in: [QueueEntryStatus.ADMITTED, QueueEntryStatus.WAITING] },
      },
      orderBy: { sequenceNumber: 'asc' },
    })

    if (existente) {
      if (existente.status === QueueEntryStatus.ADMITTED) {
        // Reemite token seguro de uso único exclusivo para esta sessão mantendo a MESMA vaga
        const { rawToken, tokenHash } = gerarTokenSeguro()
        const novoExpiresAt =
          existente.expiresAt && existente.expiresAt > agora
            ? existente.expiresAt
            : new Date(agora.getTime() + config.grantTtlSeconds * 1000)

        await tx.purchaseQueueEntry.update({
          where: { id: existente.id },
          data: {
            tokenHash,
            lastHeartbeatAt: agora,
            expiresAt: novoExpiresAt,
          },
        })

        const [ativosRifa, ativosGlobal, totalWaiting] = await Promise.all([
          tx.purchaseQueueEntry.count({
            where: {
              raffleId: rifa.id,
              status: QueueEntryStatus.ADMITTED,
              expiresAt: { gt: agora },
            },
          }),
          tx.purchaseQueueEntry.count({
            where: {
              status: QueueEntryStatus.ADMITTED,
              expiresAt: { gt: agora },
            },
          }),
          tx.purchaseQueueEntry.count({
            where: { raffleId: rifa.id, status: QueueEntryStatus.WAITING },
          }),
        ])

        return {
          entryId: existente.id,
          status: 'ADMITTED' as const,
          queueToken: rawToken,
          expiresAt: novoExpiresAt.toISOString(),
          position: 0,
          totalWaiting,
          raffleLimit: limiteRifa,
          raffleActive: ativosRifa,
          globalLimit: config.globalMaxConcurrent,
          globalActive: ativosGlobal,
          pollIntervalMs: 0,
          message: 'Vaga liberada! Você já pode concluir sua pré-compra.',
        }
      }

      // Sessão já está em WAITING: apenas atualiza heartbeat e retorna posição exata sem duplicar
      await tx.purchaseQueueEntry.update({
        where: { id: existente.id },
        data: { lastHeartbeatAt: agora },
      })

      const [{ position, totalWaiting }, ativosRifa, ativosGlobal] =
        await Promise.all([
          calcularPosicaoFilaNaTransacao(tx, rifa.id, existente.sequenceNumber),
          tx.purchaseQueueEntry.count({
            where: {
              raffleId: rifa.id,
              status: QueueEntryStatus.ADMITTED,
              expiresAt: { gt: agora },
            },
          }),
          tx.purchaseQueueEntry.count({
            where: {
              status: QueueEntryStatus.ADMITTED,
              expiresAt: { gt: agora },
            },
          }),
        ])

      return {
        entryId: existente.id,
        status: 'WAITING' as const,
        queueToken: null,
        expiresAt: null,
        position,
        totalWaiting,
        raffleLimit: limiteRifa,
        raffleActive: ativosRifa,
        globalLimit: config.globalMaxConcurrent,
        globalActive: ativosGlobal,
        pollIntervalMs: calcularIntervaloPolling(position),
        message:
          'Esta rifa está recebendo muitos acessos neste momento. Você está na fila e será atendido assim que houver disponibilidade. Não feche esta página.',
      }
    }

    // 4. Nova entrada: verifica capacidade individual da rifa, fila existente e limite global
    const [ativosRifa, esperandoRifa, ativosGlobal] = await Promise.all([
      tx.purchaseQueueEntry.count({
        where: {
          raffleId: rifa.id,
          status: QueueEntryStatus.ADMITTED,
          expiresAt: { gt: agora },
        },
      }),
      tx.purchaseQueueEntry.count({
        where: {
          raffleId: rifa.id,
          status: QueueEntryStatus.WAITING,
        },
      }),
      tx.purchaseQueueEntry.count({
        where: {
          status: QueueEntryStatus.ADMITTED,
          expiresAt: { gt: agora },
        },
      }),
    ])

    const podeAdmitirDireto =
      esperandoRifa === 0 &&
      ativosRifa < limiteRifa &&
      ativosGlobal < config.globalMaxConcurrent

    if (podeAdmitirDireto) {
      const { rawToken, tokenHash } = gerarTokenSeguro()
      const expiresAt = new Date(
        agora.getTime() + config.grantTtlSeconds * 1000
      )

      const criada = await tx.purchaseQueueEntry.create({
        data: {
          raffleId: rifa.id,
          sessionId,
          fingerprintHash: fingerprintHash ?? null,
          status: QueueEntryStatus.ADMITTED,
          tokenHash,
          admittedAt: agora,
          expiresAt,
          lastHeartbeatAt: agora,
        },
      })

      const novosAtivosRifa = ativosRifa + 1
      const novosAtivosGlobal = ativosGlobal + 1

      if (novosAtivosRifa / limiteRifa >= 0.8) {
        alertaRifa = {
          raffleId: rifa.id,
          title: rifa.title,
          ativos: novosAtivosRifa,
          limite: limiteRifa,
        }
      }
      if (novosAtivosGlobal / config.globalMaxConcurrent >= 0.8) {
        alertaGlobal = {
          ativos: novosAtivosGlobal,
          limite: config.globalMaxConcurrent,
        }
      }

      return {
        entryId: criada.id,
        status: 'ADMITTED' as const,
        queueToken: rawToken,
        expiresAt: expiresAt.toISOString(),
        position: 0,
        totalWaiting: 0,
        raffleLimit: limiteRifa,
        raffleActive: novosAtivosRifa,
        globalLimit: config.globalMaxConcurrent,
        globalActive: novosAtivosGlobal,
        pollIntervalMs: 0,
        message: 'Vaga liberada! Você já pode concluir sua pré-compra.',
      }
    }

    // Sem vaga imediata (limite individual ou global atingido): registra em WAITING (FIFO)
    const criadaEspera = await tx.purchaseQueueEntry.create({
      data: {
        raffleId: rifa.id,
        sessionId,
        fingerprintHash: fingerprintHash ?? null,
        status: QueueEntryStatus.WAITING,
        lastHeartbeatAt: agora,
      },
    })

    const { position, totalWaiting } = await calcularPosicaoFilaNaTransacao(
      tx,
      rifa.id,
      criadaEspera.sequenceNumber
    )

    if (totalWaiting > rifa.peakQueueSize) {
      await tx.raffle.update({
        where: { id: rifa.id },
        data: { peakQueueSize: totalWaiting },
      })
    }

    if (ativosRifa / limiteRifa >= 0.8) {
      alertaRifa = {
        raffleId: rifa.id,
        title: rifa.title,
        ativos: ativosRifa,
        limite: limiteRifa,
      }
    }
    if (ativosGlobal / config.globalMaxConcurrent >= 0.8) {
      alertaGlobal = {
        ativos: ativosGlobal,
        limite: config.globalMaxConcurrent,
      }
    }

    return {
      entryId: criadaEspera.id,
      status: 'WAITING' as const,
      queueToken: null,
      expiresAt: null,
      position,
      totalWaiting,
      raffleLimit: limiteRifa,
      raffleActive: ativosRifa,
      globalLimit: config.globalMaxConcurrent,
      globalActive: ativosGlobal,
      pollIntervalMs: calcularIntervaloPolling(position),
      message:
        'Esta rifa está recebendo muitos acessos neste momento. Você está na fila e será atendido assim que houver disponibilidade. Não feche esta página.',
    }
  })

  // Dispara alertas assíncronos fora da transação para não segurar o lock
  if (alertaRifa) {
    const info = alertaRifa as {
      raffleId: string
      title: string
      ativos: number
      limite: number
    }
    void registrarAlertaCapacidade({
      severity: info.ativos >= info.limite ? 'CRITICAL' : 'WARNING',
      category: 'RAFFLE_NEAR_LIMIT',
      raffleId: info.raffleId,
      message: `Rifa "${info.title}" atingiu ${info.ativos}/${info.limite} operações simultâneas.`,
      metadata: { ativos: info.ativos, limite: info.limite },
    })
  }
  if (alertaGlobal) {
    const info = alertaGlobal as { ativos: number; limite: number }
    void registrarAlertaCapacidade({
      severity: info.ativos >= info.limite ? 'CRITICAL' : 'WARNING',
      category: 'GLOBAL_NEAR_LIMIT',
      message: `Capacidade global da plataforma em ${info.ativos}/${info.limite} operações simultâneas.`,
      metadata: { ativos: info.ativos, limite: info.limite },
    })
  }

  return resultado
}

/**
 * Consulta o status atual e posição na fila para uma sessão específica,
 * enviando heartbeat e promovendo automaticamente assim que houver vaga.
 */
export async function consultarStatusDaFila({
  raffleId,
  entryId,
  sessionId,
}: {
  raffleId: string
  entryId: string
  sessionId: string
}): Promise<ResultadoStatusFila> {
  const config = await obterConfiguracaoCapacidade()
  const agora = new Date()

  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${ADVISORY_LOCK_KEY})`

    await expirarVagasNaTransacao(tx, agora, config)

    const entrada = await tx.purchaseQueueEntry.findUnique({
      where: { id: entryId },
    })

    if (!entrada || entrada.raffleId !== raffleId || entrada.sessionId !== sessionId) {
      throw new QueueCapacityError(
        'Sessão de fila não encontrada ou inválida.',
        404,
        'QUEUE_ENTRY_NOT_FOUND'
      )
    }

    // Se ainda está em WAITING, atualiza heartbeat e tenta promover em ordem FIFO
    if (entrada.status === QueueEntryStatus.WAITING) {
      await tx.purchaseQueueEntry.update({
        where: { id: entrada.id },
        data: { lastHeartbeatAt: agora },
      })

      await promoverProximosNaTransacao(tx, agora, config, raffleId)
    }

    const atualizada = await tx.purchaseQueueEntry.findUnique({
      where: { id: entrada.id },
    })

    if (!atualizada) {
      throw new QueueCapacityError(
        'Sessão de fila não encontrada.',
        404,
        'QUEUE_ENTRY_NOT_FOUND'
      )
    }

    if (atualizada.status === QueueEntryStatus.ADMITTED) {
      // Gera e entrega o token temporário exclusivo para esta sessão
      const { rawToken, tokenHash } = gerarTokenSeguro()
      const expiresAt =
        atualizada.expiresAt && atualizada.expiresAt > agora
          ? atualizada.expiresAt
          : new Date(agora.getTime() + config.grantTtlSeconds * 1000)

      await tx.purchaseQueueEntry.update({
        where: { id: atualizada.id },
        data: {
          tokenHash,
          expiresAt,
          lastHeartbeatAt: agora,
        },
      })

      return {
        entryId: atualizada.id,
        status: QueueEntryStatus.ADMITTED,
        queueToken: rawToken,
        expiresAt: expiresAt.toISOString(),
        position: 0,
        totalWaiting: 0,
        pollIntervalMs: 0,
        message: 'Sua vez chegou! Vaga liberada para preencher e confirmar sua pré-compra.',
      }
    }

    if (atualizada.status === QueueEntryStatus.WAITING) {
      const { position, totalWaiting } = await calcularPosicaoFilaNaTransacao(
        tx,
        raffleId,
        atualizada.sequenceNumber
      )

      return {
        entryId: atualizada.id,
        status: QueueEntryStatus.WAITING,
        queueToken: null,
        expiresAt: null,
        position,
        totalWaiting,
        pollIntervalMs: calcularIntervaloPolling(position),
        message:
          'Esta rifa está recebendo muitos acessos neste momento. Você está na fila e será atendido assim que houver disponibilidade. Não feche esta página.',
      }
    }

    return {
      entryId: atualizada.id,
      status: atualizada.status,
      queueToken: null,
      expiresAt: null,
      position: 0,
      totalWaiting: 0,
      pollIntervalMs: 0,
      message:
        atualizada.status === QueueEntryStatus.EXPIRED
          ? 'Sua permissão de atendimento expirou por inatividade. Clique novamente para continuar.'
          : atualizada.status === QueueEntryStatus.COMPLETED
          ? 'Pré-compra registrada com sucesso!'
          : 'Operação encerrada.',
    }
  })
}

/**
 * Libera idempotentemente uma vaga (cancelamento do comprador ou saída da fila)
 * e promove imediatamente o próximo da fila.
 */
export async function liberarEntradaDaFila({
  raffleId,
  entryId,
  sessionId,
  reason = 'CANCELLED',
  errorMessage,
}: {
  raffleId: string
  entryId: string
  sessionId: string
  reason?: 'CANCELLED' | 'FAILED'
  errorMessage?: string
}): Promise<{ released: boolean; status: QueueEntryStatus }> {
  const config = await obterConfiguracaoCapacidade()
  const agora = new Date()

  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${ADVISORY_LOCK_KEY})`

    const entrada = await tx.purchaseQueueEntry.findUnique({
      where: { id: entryId },
    })

    if (!entrada || entrada.raffleId !== raffleId || entrada.sessionId !== sessionId) {
      return { released: false, status: QueueEntryStatus.CANCELLED }
    }

    // Idempotência: se já foi finalizada antes, apenas retorna o estado atual
    if (
      entrada.status !== QueueEntryStatus.WAITING &&
      entrada.status !== QueueEntryStatus.ADMITTED
    ) {
      return { released: false, status: entrada.status }
    }

    const novoStatus =
      reason === 'FAILED' ? QueueEntryStatus.FAILED : QueueEntryStatus.CANCELLED

    await tx.purchaseQueueEntry.update({
      where: { id: entrada.id },
      data: {
        status: novoStatus,
        tokenHash: null,
        releasedAt: agora,
        errorMessage: errorMessage ?? null,
      },
    })

    await expirarVagasNaTransacao(tx, agora, config)
    await promoverProximosNaTransacao(tx, agora, config, raffleId)

    return { released: true, status: novoStatus }
  })
}

/**
 * Valida e consome atomicamente o token de autorização (uso único) ANTES de criar a pré-compra.
 * - Impede reuso de token já consumido ou uso de token expirado (mesmo em requisições paralelas).
 * - Caso o cliente chame POST /orders diretamente sem queueToken (ex.: integração direta),
 *   tenta admissão imediata se houver vaga livre e fila vazia; caso contrário rejeita com 429 (queueRequired).
 */
export async function reivindicarPermissaoParaPreCompra({
  raffleId,
  sessionId,
  queueToken,
  fingerprintHash,
}: {
  raffleId: string
  sessionId: string
  queueToken?: string
  fingerprintHash?: string
}): Promise<{ entryId: string }> {
  const config = await obterConfiguracaoCapacidade()
  const agora = new Date()

  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${ADVISORY_LOCK_KEY})`

    await expirarVagasNaTransacao(tx, agora, config)

    // Fluxo padrão com token de autorização emitido pela fila
    if (queueToken && queueToken.trim().length > 0) {
      const hash = hashToken(queueToken.trim())
      const entrada = await tx.purchaseQueueEntry.findUnique({
        where: { tokenHash: hash },
      })

      if (!entrada || entrada.raffleId !== raffleId) {
        throw new QueueCapacityError(
          'Sua autorização de atendimento é inválida ou já foi utilizada. Clique em "Continuar pré-compra" novamente.',
          403,
          'INVALID_QUEUE_TOKEN'
        )
      }

      if (entrada.sessionId !== sessionId) {
        throw new QueueCapacityError(
          'Esta autorização de fila pertence a outra sessão.',
          403,
          'SESSION_MISMATCH'
        )
      }

      if (entrada.status !== QueueEntryStatus.ADMITTED) {
        throw new QueueCapacityError(
          'Esta autorização de fila já foi consumida ou encerrada.',
          409,
          'QUEUE_TOKEN_ALREADY_USED'
        )
      }

      if (!entrada.expiresAt || entrada.expiresAt <= agora) {
        await tx.purchaseQueueEntry.update({
          where: { id: entrada.id },
          data: {
            status: QueueEntryStatus.EXPIRED,
            tokenHash: null,
            releasedAt: agora,
          },
        })
        await promoverProximosNaTransacao(tx, agora, config, raffleId)
        throw new QueueCapacityError(
          'O prazo da sua vaga de atendimento expirou. Clique em "Continuar pré-compra" para obter uma nova vaga.',
          409,
          'QUEUE_TOKEN_EXPIRED'
        )
      }

      // Consome atomicamente o tokenHash (impede qualquer reuso paralelo com o mesmo token)
      const claimed = await tx.purchaseQueueEntry.updateMany({
        where: {
          id: entrada.id,
          status: QueueEntryStatus.ADMITTED,
          tokenHash: hash,
          expiresAt: { gt: agora },
        },
        data: {
          tokenHash: null,
          lastHeartbeatAt: agora,
        },
      })

      if (claimed.count !== 1) {
        throw new QueueCapacityError(
          'Esta autorização já está sendo processada ou foi consumida.',
          409,
          'QUEUE_TOKEN_ALREADY_USED'
        )
      }

      return { entryId: entrada.id }
    }

    // Fallback para chamada direta sem token: admite somente se não houver fila E houver vaga individual + global
    const rifa = await tx.raffle.findUnique({
      where: { id: raffleId },
      select: { id: true, status: true, maxConcurrentOps: true },
    })

    if (!rifa || rifa.status !== RaffleStatus.ACTIVE) {
      throw new QueueCapacityError(
        'Esta rifa não está ativa para novas participações.',
        404,
        'RAFFLE_INACTIVE'
      )
    }

    const limiteRifa = rifa.maxConcurrentOps ?? config.defaultRaffleLimit
    const [ativosRifa, esperandoRifa, ativosGlobal] = await Promise.all([
      tx.purchaseQueueEntry.count({
        where: {
          raffleId: rifa.id,
          status: QueueEntryStatus.ADMITTED,
          expiresAt: { gt: agora },
        },
      }),
      tx.purchaseQueueEntry.count({
        where: {
          raffleId: rifa.id,
          status: QueueEntryStatus.WAITING,
        },
      }),
      tx.purchaseQueueEntry.count({
        where: {
          status: QueueEntryStatus.ADMITTED,
          expiresAt: { gt: agora },
        },
      }),
    ])

    if (
      esperandoRifa > 0 ||
      ativosRifa >= limiteRifa ||
      ativosGlobal >= config.globalMaxConcurrent
    ) {
      throw new QueueCapacityError(
        'Esta rifa está recebendo muitos acessos neste momento. Entre na fila de atendimento para prosseguir.',
        429,
        'QUEUE_REQUIRED'
      )
    }

    const expiresAt = new Date(agora.getTime() + config.grantTtlSeconds * 1000)
    const criada = await tx.purchaseQueueEntry.create({
      data: {
        raffleId: rifa.id,
        sessionId,
        fingerprintHash: fingerprintHash ?? null,
        status: QueueEntryStatus.ADMITTED,
        tokenHash: null, // Já reivindicada para esta operação imediata
        admittedAt: agora,
        expiresAt,
        lastHeartbeatAt: agora,
      },
    })

    return { entryId: criada.id }
  })
}

/**
 * Conclui a vaga de atendimento imediatamente após o registro da pré-compra (ou falha),
 * liberando a vaga na hora (NÃO fica presa durante os 5 minutos de pagamento!) e promovendo o próximo.
 */
export async function finalizarPermissaoPreCompra({
  raffleId,
  entryId,
  success,
  orderId,
  errorMessage,
}: {
  raffleId: string
  entryId: string
  success: boolean
  orderId?: string
  errorMessage?: string
}): Promise<void> {
  const config = await obterConfiguracaoCapacidade()
  const agora = new Date()

  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${ADVISORY_LOCK_KEY})`

    await tx.purchaseQueueEntry.updateMany({
      where: {
        id: entryId,
        raffleId,
        status: QueueEntryStatus.ADMITTED,
      },
      data: {
        status: success ? QueueEntryStatus.COMPLETED : QueueEntryStatus.FAILED,
        orderId: success ? orderId ?? null : null,
        completedAt: success ? agora : null,
        releasedAt: agora,
        tokenHash: null,
        errorMessage: success ? null : errorMessage?.slice(0, 300) ?? null,
      },
    })

    await expirarVagasNaTransacao(tx, agora, config)
    await promoverProximosNaTransacao(tx, agora, config, raffleId)
  })
}

/**
 * Rotina centralizada de manutenção econômica:
 * - Expira pré-compras vencidas (> 5 min) de todas as rifas afetadas;
 * - Expira vagas ADMITTED/WAITING vencidas e promove próximos da fila;
 * - Remove registros históricos finalizados com mais de 7 dias para evitar crescimento indefinido.
 */
export async function executarManutencaoCapacidade(): Promise<{
  rafflesSynchronized: number
  admittedExpired: number
  waitingExpired: number
  promoted: number
  purgedOldEntries: number
  purgedOldAlerts: number
}> {
  const [syncRes, config] = await Promise.all([
    sincronizarTodasExpiracoesPendentes(),
    obterConfiguracaoCapacidade(),
  ])

  const agora = new Date()
  const corteRetencao = new Date(
    agora.getTime() - QUEUE_RETENTION_DAYS * 24 * 60 * 60 * 1000
  )

  const filaRes = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${ADVISORY_LOCK_KEY})`
    const exp = await expirarVagasNaTransacao(tx, agora, config)
    const promoted = await promoverProximosNaTransacao(tx, agora, config)
    return { ...exp, promoted }
  })

  const [purgedEntries, purgedAlerts] = await Promise.all([
    prisma.purchaseQueueEntry.deleteMany({
      where: {
        status: {
          in: [
            QueueEntryStatus.COMPLETED,
            QueueEntryStatus.CANCELLED,
            QueueEntryStatus.EXPIRED,
            QueueEntryStatus.FAILED,
          ],
        },
        createdAt: { lt: corteRetencao },
      },
    }),
    prisma.capacityAlertLog.deleteMany({
      where: {
        createdAt: { lt: corteRetencao },
      },
    }),
  ])

  return {
    rafflesSynchronized: syncRes.rafflesSynchronized,
    admittedExpired: filaRes.admittedExpired,
    waitingExpired: filaRes.waitingExpired,
    promoted: filaRes.promoted,
    purgedOldEntries: purgedEntries.count,
    purgedOldAlerts: purgedAlerts.count,
  }
}

/**
 * Consolida todas as métricas, estatísticas por rifa e alertas para o Painel Administrativo.
 */
export async function obterPainelMonitoramentoAdmin() {
  const inicioDbMs = Date.now()
  let dbHealthy = true
  let dbLatencyMs = 0

  try {
    await prisma.$queryRaw`SELECT 1`
    dbLatencyMs = Date.now() - inicioDbMs
  } catch (erro) {
    dbHealthy = false
    dbLatencyMs = Date.now() - inicioDbMs
    console.error('[queueService] Erro de comunicação com o PostgreSQL:', erro)
    return {
      dbHealthy,
      dbLatencyMs,
      config: null,
      overview: {
        estimatedVisitors: contarVisitantesSimultaneosEstimados(),
        activeOperations: 0,
        waitingTotal: 0,
        rafflesWithActiveQueue: 0,
        globalLimit: 500,
        globalUtilizationPercent: 0,
        rateLimitBlocksLast5Min: contarBloqueiosRateLimitRecentes(),
      },
      raffles: [],
      alerts: [
        {
          id: 'live-db-error',
          severity: 'CRITICAL',
          category: 'DB_ERROR',
          raffleId: null,
          raffleTitle: null,
          message: 'Falha de comunicação com o banco de dados PostgreSQL.',
          createdAt: new Date().toISOString(),
        },
      ],
    }
  }

  const config = await obterConfiguracaoCapacidade(true)
  const agora = new Date()

  // Garante expiração atualizada antes de gerar o retrato administrativo
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${ADVISORY_LOCK_KEY})`
    await expirarVagasNaTransacao(tx, agora, config)
    await promoverProximosNaTransacao(tx, agora, config)
  })

  const [rifas, contagensAgrupadas, alertasRecentes] = await Promise.all([
    prisma.raffle.findMany({
      where: { status: { in: [RaffleStatus.ACTIVE, RaffleStatus.DRAFT] } },
      orderBy: [{ status: 'asc' }, { updatedAt: 'desc' }],
      select: {
        id: true,
        slug: true,
        title: true,
        status: true,
        maxConcurrentOps: true,
        peakQueueSize: true,
      },
    }),
    prisma.purchaseQueueEntry.groupBy({
      by: ['raffleId', 'status'],
      _count: { _all: true },
    }),
    prisma.capacityAlertLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: 30,
      include: {
        raffle: { select: { title: true } },
      },
    }),
  ])

  // Agrupa contagens por rifa em memória
  const mapaMetricas = new Map<
    string,
    {
      active: number
      waiting: number
      completed: number
      expired: number
      failed: number
      cancelled: number
    }
  >()

  for (const linha of contagensAgrupadas) {
    const atual = mapaMetricas.get(linha.raffleId) ?? {
      active: 0,
      waiting: 0,
      completed: 0,
      expired: 0,
      failed: 0,
      cancelled: 0,
    }
    if (linha.status === QueueEntryStatus.ADMITTED) atual.active = linha._count._all
    if (linha.status === QueueEntryStatus.WAITING) atual.waiting = linha._count._all
    if (linha.status === QueueEntryStatus.COMPLETED) atual.completed = linha._count._all
    if (linha.status === QueueEntryStatus.EXPIRED) atual.expired = linha._count._all
    if (linha.status === QueueEntryStatus.FAILED) atual.failed = linha._count._all
    if (linha.status === QueueEntryStatus.CANCELLED) atual.cancelled = linha._count._all
    mapaMetricas.set(linha.raffleId, atual)
  }

  let activeOperations = 0
  let waitingTotal = 0
  let rafflesWithActiveQueue = 0

  const alertasAoVivo: Array<{
    id: string
    severity: string
    category: string
    raffleId: string | null
    raffleTitle: string | null
    message: string
    createdAt: string
  }> = []

  const listaRifas = rifas.map((rifa) => {
    const m = mapaMetricas.get(rifa.id) ?? {
      active: 0,
      waiting: 0,
      completed: 0,
      expired: 0,
      failed: 0,
      cancelled: 0,
    }
    const effectiveLimit = rifa.maxConcurrentOps ?? config.defaultRaffleLimit
    const utilizationPercent =
      effectiveLimit > 0 ? Math.min(100, Math.round((m.active / effectiveLimit) * 100)) : 0

    activeOperations += m.active
    waitingTotal += m.waiting
    if (m.waiting > 0) rafflesWithActiveQueue += 1

    if (effectiveLimit > 0 && m.active / effectiveLimit >= 0.8) {
      alertasAoVivo.push({
        id: `live-raffle-${rifa.id}`,
        severity: m.active >= effectiveLimit ? 'CRITICAL' : 'WARNING',
        category: 'RAFFLE_NEAR_LIMIT',
        raffleId: rifa.id,
        raffleTitle: rifa.title,
        message: `Rifa "${rifa.title}" em ${m.active}/${effectiveLimit} operações (${utilizationPercent}%), com ${m.waiting} na fila.`,
        createdAt: agora.toISOString(),
      })
    }

    return {
      id: rifa.id,
      slug: rifa.slug,
      title: rifa.title,
      status: rifa.status,
      customLimit: rifa.maxConcurrentOps,
      effectiveLimit,
      activeOperations: m.active,
      waitingCount: m.waiting,
      peakQueueSize: Math.max(rifa.peakQueueSize, m.waiting),
      completedCount: m.completed,
      expiredCount: m.expired,
      failedCount: m.failed,
      utilizationPercent,
    }
  })

  const globalUtilizationPercent =
    config.globalMaxConcurrent > 0
      ? Math.min(100, Math.round((activeOperations / config.globalMaxConcurrent) * 100))
      : 0

  if (globalUtilizationPercent >= 80) {
    alertasAoVivo.push({
      id: 'live-global-limit',
      severity: globalUtilizationPercent >= 100 ? 'CRITICAL' : 'WARNING',
      category: 'GLOBAL_NEAR_LIMIT',
      raffleId: null,
      raffleTitle: null,
      message: `Capacidade global da plataforma em ${activeOperations}/${config.globalMaxConcurrent} (${globalUtilizationPercent}%).`,
      createdAt: agora.toISOString(),
    })
  }

  const rateLimitBlocksLast5Min = contarBloqueiosRateLimitRecentes()
  if (rateLimitBlocksLast5Min >= 5) {
    alertasAoVivo.push({
      id: 'live-rate-spike',
      severity: 'WARNING',
      category: 'RATE_LIMIT_SPIKE',
      raffleId: null,
      raffleTitle: null,
      message: `Aumento anormal de requisições detectado: ${rateLimitBlocksLast5Min} bloqueios de frequência nos últimos 5 minutos.`,
      createdAt: agora.toISOString(),
    })
  }

  const alertasPersistidos = alertasRecentes.map((a) => ({
    id: a.id,
    severity: a.severity,
    category: a.category,
    raffleId: a.raffleId,
    raffleTitle: a.raffle?.title ?? null,
    message: a.message,
    createdAt: a.createdAt.toISOString(),
  }))

  return {
    dbHealthy,
    dbLatencyMs,
    config,
    overview: {
      estimatedVisitors: contarVisitantesSimultaneosEstimados(),
      activeOperations,
      waitingTotal,
      rafflesWithActiveQueue,
      globalLimit: config.globalMaxConcurrent,
      globalUtilizationPercent,
      rateLimitBlocksLast5Min,
    },
    raffles: listaRifas,
    alerts: [...alertasAoVivo, ...alertasPersistidos].slice(0, 35),
  }
}
