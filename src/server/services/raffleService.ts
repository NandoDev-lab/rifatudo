import crypto from 'node:crypto'
import {
  BoardType,
  PaymentMode,
  Prisma,
  PrizeType,
  RaffleStatus,
  RaffleVisibility,
} from '@prisma/client'
import { prisma } from '@/server/db'
import { sincronizarExpiracoesRifa } from '@/server/services/orderService'
import {
  MAX_COTAS_CARTELA,
  PASSO_COTAS,
} from '@/server/services/billingService'

// Dados já validados para criação de uma nova rifa no banco de dados
export interface CriarRifaInput {
  ownerId: string
  title: string
  description?: string
  themeKey: string
  boardType: BoardType
  prizeType: PrizeType
  prizeTitle?: string
  prizeCashValue?: number | null
  prizeImageUrl?: string | null
  ticketPrice: number
  totalTickets: number
  customNames?: string[]
  visibility: RaffleVisibility
  paymentMode: PaymentMode
  manualPixKey?: string
  rules?: string[]
  drawDate?: Date | null
  publishNow: boolean
  publicationPaid?: boolean
}

// Resumo serializável de uma rifa para exibição no painel do organizador
export interface ResumoRifaOrganizador {
  id: string
  slug: string
  title: string
  themeKey: string
  boardType: BoardType
  prizeType: PrizeType
  prizeTitle: string | null
  prizeCashValue: number | null
  prizeImageUrl: string | null
  ticketPrice: number
  totalTickets: number
  visibility: RaffleVisibility
  paymentMode: PaymentMode
  status: RaffleStatus
  publicationPaid: boolean
  drawDate: string | null
  createdAt: string
  counts: {
    available: number
    reserved: number
    paid: number
  }
  confirmedRevenue: number
}

// Item serializável exibido na Vitrine Pública (/rifas)
export interface ResumoRifaVitrine {
  id: string
  slug: string
  title: string
  description: string | null
  themeKey: string
  boardType: BoardType
  prizeType: PrizeType
  prizeTitle: string | null
  prizeCashValue: number | null
  prizeImageUrl: string | null
  ticketPrice: number
  totalTickets: number
  paymentMode: PaymentMode
  drawDate: string | null
  ownerName: string
  counts: {
    available: number
    reserved: number
    paid: number
  }
}

export interface FiltrosVitrine {
  search?: string
  boardType?: BoardType
  prizeType?: PrizeType
}

/**
 * Lista todas as rifas ativas com visibilidade PUBLIC para a Vitrine Pública (/rifas).
 * Rifas configuradas como UNLISTED (privadas por link) ou DRAFT nunca aparecem aqui.
 */
export async function listarRifasPublicas(
  filtros: FiltrosVitrine = {}
): Promise<ResumoRifaVitrine[]> {
  const termo = filtros.search?.trim()

  const where: Prisma.RaffleWhereInput = {
    visibility: RaffleVisibility.PUBLIC,
    status: RaffleStatus.ACTIVE,
    ...(filtros.boardType ? { boardType: filtros.boardType } : {}),
    ...(filtros.prizeType ? { prizeType: filtros.prizeType } : {}),
    ...(termo
      ? {
          OR: [
            { title: { contains: termo, mode: 'insensitive' } },
            { description: { contains: termo, mode: 'insensitive' } },
            { prizeTitle: { contains: termo, mode: 'insensitive' } },
          ],
        }
      : {}),
  }

  const rifas = await prisma.raffle.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    include: {
      owner: { select: { name: true } },
    },
    take: 48,
  })

  if (rifas.length === 0) {
    return []
  }

  // Sincroniza eventuais pré-compras expiradas antes de calcular contagens da vitrine
  await Promise.all(rifas.map((r) => sincronizarExpiracoesRifa(r.id)))

  const agrupamento = await prisma.ticket.groupBy({
    by: ['raffleId', 'status'],
    where: { raffleId: { in: rifas.map((r) => r.id) } },
    _count: { _all: true },
  })

  const mapaContagens = new Map<
    string,
    { available: number; reserved: number; paid: number }
  >()

  for (const item of agrupamento) {
    const atual = mapaContagens.get(item.raffleId) ?? {
      available: 0,
      reserved: 0,
      paid: 0,
    }
    if (item.status === 'AVAILABLE') atual.available = item._count._all
    if (item.status === 'RESERVED') atual.reserved = item._count._all
    if (item.status === 'PAID') atual.paid = item._count._all
    mapaContagens.set(item.raffleId, atual)
  }

  return rifas.map((rifa) => ({
    id: rifa.id,
    slug: rifa.slug,
    title: rifa.title,
    description: rifa.description,
    themeKey: rifa.themeKey,
    boardType: rifa.boardType,
    prizeType: rifa.prizeType,
    prizeTitle: rifa.prizeTitle,
    prizeCashValue:
      rifa.prizeCashValue != null ? Number(rifa.prizeCashValue) : null,
    prizeImageUrl: rifa.prizeImageUrl,
    ticketPrice: Number(rifa.ticketPrice),
    totalTickets: rifa.totalTickets,
    paymentMode: rifa.paymentMode,
    drawDate: rifa.drawDate ? rifa.drawDate.toISOString() : null,
    ownerName: rifa.owner.name,
    counts: mapaContagens.get(rifa.id) ?? {
      available: rifa.totalTickets,
      reserved: 0,
      paid: 0,
    },
  }))
}

/**
 * Converte o título da rifa em um slug amigável para URL com sufixo único.
 */
export function gerarSlugRifa(titulo: string): string {
  const base = titulo
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)

  const sufixo = crypto.randomBytes(3).toString('hex')
  return `${base || 'rifa'}-${sufixo}`
}

/**
 * Gera os códigos das cotas conforme o tipo de cartela escolhido:
 * - NUMBERS: números sequenciais padronizados com zeros à esquerda ("001" .. "100").
 * - NAMES: lista deduplicada de nomes fornecidos pelo organizador.
 */
export function gerarCodigosCartela(
  boardType: BoardType,
  totalTickets: number,
  customNames?: string[]
): string[] {
  if (boardType === 'NAMES') {
    const vistos = new Set<string>()
    const nomesLimpos: string[] = []

    for (const item of customNames ?? []) {
      const nome = item.trim()
      const chave = nome.toLowerCase()
      if (nome && !vistos.has(chave)) {
        vistos.add(chave)
        nomesLimpos.push(nome)
      }
    }

    if (nomesLimpos.length < 2) {
      throw new Error('Informe pelo menos 2 nomes distintos para a cartela de nomes.')
    }
    if (nomesLimpos.length > MAX_COTAS_CARTELA) {
      throw new Error(`A cartela de nomes suporta no máximo ${MAX_COTAS_CARTELA} nomes por rifa.`)
    }

    return nomesLimpos
  }

  // Cartela numérica: múltiplos de 10 entre 10 e 100, padronizados com 3 dígitos ("001".."100")
  if (
    totalTickets < PASSO_COTAS ||
    totalTickets > MAX_COTAS_CARTELA ||
    totalTickets % PASSO_COTAS !== 0
  ) {
    throw new Error(
      `A quantidade de números deve ser de 10 em 10, entre ${PASSO_COTAS} e ${MAX_COTAS_CARTELA}.`
    )
  }

  return Array.from({ length: totalTickets }, (_, indice) =>
    String(indice + 1).padStart(3, '0')
  )
}

/**
 * Cria a rifa e gera todas as suas cotas atomicamente em uma única transação PostgreSQL.
 */
export async function criarRifaComCotas(input: CriarRifaInput) {
  const codigos = gerarCodigosCartela(
    input.boardType,
    input.totalTickets,
    input.customNames
  )

  const slug = gerarSlugRifa(input.title)
  const regrasLimpas = (input.rules ?? [])
    .map((r) => r.trim())
    .filter(Boolean)

  return prisma.$transaction(async (tx) => {
    const rifa = await tx.raffle.create({
      data: {
        ownerId: input.ownerId,
        slug,
        title: input.title,
        description: input.description || null,
        themeKey: input.themeKey,
        boardType: input.boardType,
        prizeType: input.prizeType,
        prizeTitle: input.prizeTitle || null,
        prizeCashValue:
          input.prizeType === 'CASH' && input.prizeCashValue != null
            ? new Prisma.Decimal(input.prizeCashValue.toFixed(2))
            : null,
        prizeImageUrl:
          input.prizeType === 'OBJECT' ? input.prizeImageUrl || null : null,
        ticketPrice: new Prisma.Decimal(input.ticketPrice.toFixed(2)),
        totalTickets: codigos.length,
        visibility: input.visibility,
        paymentMode: input.paymentMode,
        manualPixKey: input.manualPixKey || null,
        rules: regrasLimpas.length > 0 ? regrasLimpas : Prisma.JsonNull,
        drawDate: input.drawDate ?? null,
        status: input.publishNow ? RaffleStatus.ACTIVE : RaffleStatus.DRAFT,
        publicationPaid: Boolean(input.publicationPaid),
      },
    })

    // Inserção em lote das cotas para alto desempenho mesmo em cartelas grandes
    await tx.ticket.createMany({
      data: codigos.map((code) => ({
        raffleId: rifa.id,
        code,
      })),
    })

    return rifa
  })
}

/**
 * Lista todas as rifas do organizador com contagens reais de cotas por status
 * e arrecadação confirmada (cotas pagas x valor da cota).
 */
export async function listarRifasDoOrganizador(
  ownerId: string
): Promise<ResumoRifaOrganizador[]> {
  const rifas = await prisma.raffle.findMany({
    where: { ownerId },
    orderBy: { createdAt: 'desc' },
  })

  if (rifas.length === 0) {
    return []
  }

  // Sincroniza pré-compras expiradas das rifas ativas do organizador antes das contagens
  await Promise.all(
    rifas
      .filter((r) => r.status === RaffleStatus.ACTIVE)
      .map((r) => sincronizarExpiracoesRifa(r.id))
  )

  // Agrupa a contagem de cotas por (raffleId, status) em uma única consulta SQL
  const agrupamento = await prisma.ticket.groupBy({
    by: ['raffleId', 'status'],
    where: { raffleId: { in: rifas.map((r) => r.id) } },
    _count: { _all: true },
  })

  const mapaContagens = new Map<
    string,
    { available: number; reserved: number; paid: number }
  >()

  for (const item of agrupamento) {
    const atual = mapaContagens.get(item.raffleId) ?? {
      available: 0,
      reserved: 0,
      paid: 0,
    }
    if (item.status === 'AVAILABLE') atual.available = item._count._all
    if (item.status === 'RESERVED') atual.reserved = item._count._all
    if (item.status === 'PAID') atual.paid = item._count._all
    mapaContagens.set(item.raffleId, atual)
  }

  return rifas.map((rifa) => {
    const counts = mapaContagens.get(rifa.id) ?? {
      available: rifa.totalTickets,
      reserved: 0,
      paid: 0,
    }
    const ticketPrice = Number(rifa.ticketPrice)

    return {
      id: rifa.id,
      slug: rifa.slug,
      title: rifa.title,
      themeKey: rifa.themeKey,
      boardType: rifa.boardType,
      prizeType: rifa.prizeType,
      prizeTitle: rifa.prizeTitle,
      prizeCashValue:
        rifa.prizeCashValue != null ? Number(rifa.prizeCashValue) : null,
      prizeImageUrl: rifa.prizeImageUrl,
      ticketPrice,
      totalTickets: rifa.totalTickets,
      visibility: rifa.visibility,
      paymentMode: rifa.paymentMode,
      status: rifa.status,
      publicationPaid: rifa.publicationPaid,
      drawDate: rifa.drawDate ? rifa.drawDate.toISOString() : null,
      createdAt: rifa.createdAt.toISOString(),
      counts,
      confirmedRevenue: Number((counts.paid * ticketPrice).toFixed(2)),
    }
  })
}
