import { OrderStatus, PaymentStatus, Prisma, TicketStatus } from '@prisma/client'
import { prisma } from '@/server/db'
import { gerarPixManualDoCriador } from '@/server/providers/pixProvider'

// Prazo máximo de validade de uma pré-compra sem pagamento: 5 minutos
export const PRE_COMPRA_TTL_MS = 5 * 60 * 1000

// Intervalo mínimo entre sincronizações passivas da mesma rifa quando não há vencimento iminente
const SYNC_COOLDOWN_MS = 3000
// Micro-cache de leitura da cartela pública para absorver picos de visitantes simultâneos
const BOARD_CACHE_TTL_MS = 2000

interface EntradaCacheCartela {
  tickets: CotaPublicaView[]
  cachedAtMs: number
  earliestReservedUntilMs: number | null
}

interface EstadoOtimizacaoCartela {
  syncEmAndamento: Map<string, Promise<void>>
  ultimoSyncMs: Map<string, number>
  proximoVencimentoConhecidoMs: Map<string, number | null>
  cacheCartela: Map<string, EntradaCacheCartela>
  leituraEmAndamento: Map<string, Promise<CotaPublicaView[]>>
}

const globalBoardRef = globalThis as unknown as {
  __rifatudoBoardOpt?: EstadoOtimizacaoCartela
}

function obterEstadoCartela(): EstadoOtimizacaoCartela {
  if (!globalBoardRef.__rifatudoBoardOpt) {
    globalBoardRef.__rifatudoBoardOpt = {
      syncEmAndamento: new Map(),
      ultimoSyncMs: new Map(),
      proximoVencimentoConhecidoMs: new Map(),
      cacheCartela: new Map(),
      leituraEmAndamento: new Map(),
    }
  }
  return globalBoardRef.__rifatudoBoardOpt
}

/**
 * Invalida o micro-cache da cartela de uma rifa imediatamente após qualquer mutação
 * (nova pré-compra, pagamento confirmado, comprovante recusado, expansão ou sorteio).
 */
export function invalidarCacheCartela(raffleId: string): void {
  const estado = obterEstadoCartela()
  estado.cacheCartela.delete(raffleId)
  estado.ultimoSyncMs.delete(raffleId)
}

export interface CriarPreCompraInput {
  slug: string
  ticketCodes: string[]
  buyerName: string
  buyerPhone: string
  buyerEmail?: string
}

export interface CotaPublicaView {
  id: string
  code: string
  status: TicketStatus
  confirmedBuyerName: string | null
  prePurchaseCount: number
  reservedUntil: string | null
}

/**
 * Formata o nome do comprador confirmado para exibição pública no slot da cartela
 * (ex.: "Fernando Silva" -> "Fernando S.") preservando privacidade parcial.
 */
export function formatarNomePublicoComprador(nomeCompleto: string): string {
  const partes = nomeCompleto.trim().split(/\s+/).filter(Boolean)
  if (partes.length === 0) return 'Confirmado'
  if (partes.length === 1) return partes[0]
  return `${partes[0]} ${partes[partes.length - 1].charAt(0).toUpperCase()}.`
}

/**
 * Executa a transação real de expiração de pré-compras (> 5 min) de uma rifa no PostgreSQL.
 * Otimizada para só abrir transação de escrita quando houver pedidos vencidos ou cotas presas.
 */
async function executarSincronizacaoRifaNoBanco(raffleId: string): Promise<void> {
  const agora = new Date()
  const estado = obterEstadoCartela()

  // Verificação rápida somente leitura antes de abrir transação de escrita
  const [pedidoVencido, cotaExpirada] = await Promise.all([
    prisma.order.findFirst({
      where: {
        raffleId,
        status: OrderStatus.PENDING,
        expiresAt: { lte: agora },
      },
      select: { id: true },
    }),
    prisma.ticket.findFirst({
      where: {
        raffleId,
        status: TicketStatus.RESERVED,
        OR: [{ reservedUntil: null }, { reservedUntil: { lte: agora } }],
      },
      select: { id: true },
    }),
  ])

  if (!pedidoVencido && !cotaExpirada) {
    estado.ultimoSyncMs.set(raffleId, Date.now())
    return
  }

  let proximoVencimento: number | null = null

  await prisma.$transaction(async (tx) => {
    // 1. Localiza e expira todos os pedidos pendentes cujo prazo de 5 minutos venceu
    const pedidosVencidos = await tx.order.findMany({
      where: {
        raffleId,
        status: OrderStatus.PENDING,
        expiresAt: { lte: agora },
      },
      select: { id: true },
    })

    const idsVencidos = pedidosVencidos.map((p) => p.id)

    if (idsVencidos.length > 0) {
      await tx.order.updateMany({
        where: { id: { in: idsVencidos } },
        data: { status: OrderStatus.EXPIRED },
      })

      // Encerra também eventuais cobranças Pix pendentes vinculadas aos pedidos expirados
      await tx.payment.updateMany({
        where: {
          orderId: { in: idsVencidos },
          status: PaymentStatus.PENDING,
        },
        data: { status: PaymentStatus.REJECTED },
      })
    }

    const expirados = { count: idsVencidos.length }

    // 2. Verifica cotas em pré-compra (RESERVED) para liberar as que não têm mais interessados ativos
    const cotasEmPreCompra = await tx.ticket.findMany({
      where: {
        raffleId,
        status: TicketStatus.RESERVED,
      },
      select: {
        id: true,
        reservedUntil: true,
        orderLinks: {
          where: {
            order: {
              OR: [
                { status: OrderStatus.AWAITING_APPROVAL },
                {
                  status: OrderStatus.PENDING,
                  expiresAt: { gt: agora },
                },
              ],
            },
          },
          select: {
            order: {
              select: { expiresAt: true },
            },
          },
        },
      },
    })

    const idsParaLiberar: string[] = []
    for (const cota of cotasEmPreCompra) {
      if (cota.orderLinks.length === 0) {
        idsParaLiberar.push(cota.id)
      } else {
        const maiorPrazo = cota.orderLinks.reduce(
          (max, link) =>
            link.order.expiresAt > max ? link.order.expiresAt : max,
          cota.orderLinks[0].order.expiresAt
        )
        const ms = maiorPrazo.getTime()
        if (proximoVencimento === null || ms < proximoVencimento) {
          proximoVencimento = ms
        }

        if (
          expirados.count > 0 &&
          (!cota.reservedUntil ||
            cota.reservedUntil.getTime() !== maiorPrazo.getTime())
        ) {
          await tx.ticket.update({
            where: { id: cota.id },
            data: { reservedUntil: maiorPrazo },
          })
        }
      }
    }

    if (idsParaLiberar.length > 0) {
      await tx.ticket.updateMany({
        where: {
          id: { in: idsParaLiberar },
          status: TicketStatus.RESERVED,
        },
        data: {
          status: TicketStatus.AVAILABLE,
          reservedUntil: null,
        },
      })
    }
  })

  estado.ultimoSyncMs.set(raffleId, Date.now())
  estado.proximoVencimentoConhecidoMs.set(raffleId, proximoVencimento)
  estado.cacheCartela.delete(raffleId)
}

/**
 * Sincroniza as pré-compras expiradas (> 5 minutos sem pagamento) de uma rifa
 * usando coalescência (single-flight) + cooldown inteligente para evitar dezenas de
 * transações simultâneas no PostgreSQL sob picos de visitantes, preservando precisão exata.
 */
export async function sincronizarExpiracoesRifa(
  raffleId: string,
  opcoes: { force?: boolean } = {}
): Promise<void> {
  const estado = obterEstadoCartela()
  const agoraMs = Date.now()

  // Se já existe uma sincronização em execução para esta rifa, aguarda a mesma Promise
  const emAndamento = estado.syncEmAndamento.get(raffleId)
  if (emAndamento) {
    await emAndamento
    return
  }

  if (!opcoes.force) {
    const ultimoSync = estado.ultimoSyncMs.get(raffleId) ?? 0
    const proximoVenc = estado.proximoVencimentoConhecidoMs.get(raffleId) ?? null
    const temVencimentoAgora = proximoVenc !== null && agoraMs >= proximoVenc

    // Só pula se ainda estiver dentro do cooldown E nenhuma pré-compra conhecida acabou de vencer
    if (!temVencimentoAgora && agoraMs - ultimoSync < SYNC_COOLDOWN_MS) {
      return
    }
  }

  const promessa = executarSincronizacaoRifaNoBanco(raffleId).finally(() => {
    estado.syncEmAndamento.delete(raffleId)
  })
  estado.syncEmAndamento.set(raffleId, promessa)
  await promessa
}

/**
 * Varredura centralizada (chamada por manutenção/cron) que sincroniza apenas
 * rifas que realmente possuem pedidos PENDING vencidos ou cotas RESERVED vencidas.
 */
export async function sincronizarTodasExpiracoesPendentes(): Promise<{
  rafflesSynchronized: number
}> {
  const agora = new Date()

  const [rifasComPedidosVencidos, rifasComCotasVencidas] = await Promise.all([
    prisma.order.findMany({
      where: {
        status: OrderStatus.PENDING,
        expiresAt: { lte: agora },
      },
      distinct: ['raffleId'],
      select: { raffleId: true },
    }),
    prisma.ticket.findMany({
      where: {
        status: TicketStatus.RESERVED,
        OR: [{ reservedUntil: null }, { reservedUntil: { lte: agora } }],
      },
      distinct: ['raffleId'],
      select: { raffleId: true },
    }),
  ])

  const idsUnicos = new Set<string>()
  for (const r of rifasComPedidosVencidos) idsUnicos.add(r.raffleId)
  for (const r of rifasComCotasVencidas) idsUnicos.add(r.raffleId)

  for (const raffleId of idsUnicos) {
    await sincronizarExpiracoesRifa(raffleId, { force: true })
  }

  return { rafflesSynchronized: idsUnicos.size }
}

/**
 * Registra uma pré-compra (válida por 5 minutos) para um ou mais números/nomes.
 * Regra de negócio: permite vários usuários cadastrarem pré-compra na mesma cota
 * simultaneamente; bloqueia apenas se alguma cota selecionada já estiver PAGA.
 */
export async function criarPreCompra(input: CriarPreCompraInput) {
  const codigosUnicos = Array.from(
    new Set(input.ticketCodes.map((c) => c.trim()).filter(Boolean))
  )

  if (codigosUnicos.length === 0) {
    throw new Error('Selecione pelo menos um número ou nome na cartela.')
  }

  if (codigosUnicos.length > 50) {
    throw new Error('Selecione no máximo 50 cotas por pedido de pré-compra.')
  }

  const rifa = await prisma.raffle.findUnique({
    where: { slug: input.slug },
    include: {
      owner: { select: { name: true } },
    },
  })

  if (!rifa || rifa.status !== 'ACTIVE') {
    throw new Error('Esta rifa não está ativa para novas participações.')
  }

  // Garante estado atualizado antes de validar disponibilidade
  await sincronizarExpiracoesRifa(rifa.id, { force: true })

  const agora = new Date()
  const expiresAt = new Date(agora.getTime() + PRE_COMPRA_TTL_MS)

  const resultadoTransacao = await prisma.$transaction(async (tx) => {
    const cotas = await tx.ticket.findMany({
      where: {
        raffleId: rifa.id,
        code: { in: codigosUnicos },
      },
      include: {
        orderLinks: {
          where: {
            order: {
              OR: [
                { status: OrderStatus.AWAITING_APPROVAL },
                { status: OrderStatus.PENDING, expiresAt: { gt: agora } },
              ],
            },
          },
          select: { orderId: true },
        },
      },
    })

    if (cotas.length !== codigosUnicos.length) {
      throw new Error('Uma ou mais cotas selecionadas não pertencem a esta rifa.')
    }

    // Somente cotas já PAGAS definitivamente bloqueiam novas pré-compras
    const jaPagas = cotas.filter((c) => c.status === TicketStatus.PAID)
    if (jaPagas.length > 0) {
      throw new Error(
        `As seguintes cotas já foram confirmadas por outro comprador: ${jaPagas
          .map((c) => c.code)
          .join(', ')}.`
      )
    }

    const precoUnitario = Number(rifa.ticketPrice)
    const valorTotal = Number((precoUnitario * cotas.length).toFixed(2))

    // Cria o pedido de pré-compra com prazo de 5 minutos e vincula todas as cotas
    const pedido = await tx.order.create({
      data: {
        raffleId: rifa.id,
        buyerName: input.buyerName.trim(),
        buyerPhone: input.buyerPhone.trim(),
        buyerEmail: input.buyerEmail?.trim() || null,
        totalAmount: new Prisma.Decimal(valorTotal.toFixed(2)),
        status: OrderStatus.PENDING,
        expiresAt,
        orderTickets: {
          create: cotas.map((c) => ({ ticketId: c.id })),
        },
      },
    })

    // Coloca/mantém as cotas em estado de pré-compra (RESERVED)
    await tx.ticket.updateMany({
      where: {
        id: { in: cotas.map((c) => c.id) },
        status: { not: TicketStatus.PAID },
      },
      data: {
        status: TicketStatus.RESERVED,
        reservedUntil: expiresAt,
      },
    })

    // Calcula o maior número de interessados concorrentes dentre as cotas escolhidas
    const maxInteressadosAntes = cotas.reduce(
      (max, c) => Math.max(max, c.orderLinks.length),
      0
    )

    return {
      id: pedido.id,
      raffleId: rifa.id,
      raffleSlug: rifa.slug,
      raffleTitle: rifa.title,
      buyerName: pedido.buyerName,
      buyerPhone: pedido.buyerPhone,
      buyerEmail: pedido.buyerEmail,
      totalAmount: valorTotal,
      status: pedido.status,
      expiresAt: pedido.expiresAt.toISOString(),
      codes: cotas.map((c) => c.code),
      paymentMode: rifa.paymentMode,
      manualPixKey: rifa.manualPixKey,
      hasConcurrentBuyers: maxInteressadosAntes > 0,
      concurrentBuyersCount: maxInteressadosAntes + 1,
    }
  })

  // Atualiza cache e registra próximo vencimento conhecido para precisão de expiração
  invalidarCacheCartela(rifa.id)
  const estado = obterEstadoCartela()
  const proxAtual = estado.proximoVencimentoConhecidoMs.get(rifa.id) ?? null
  if (proxAtual === null || expiresAt.getTime() < proxAtual) {
    estado.proximoVencimentoConhecidoMs.set(rifa.id, expiresAt.getTime())
  }

  // Gera QR Code escaneável + BR Code com a chave Pix cadastrada pelo criador da rifa
  let manualPixPayload: string | null = null
  let manualPixQrCode: string | null = null

  if (rifa.manualPixKey && rifa.manualPixKey.trim().length > 0) {
    const pixCriador = await gerarPixManualDoCriador({
      chavePix: rifa.manualPixKey,
      valor: resultadoTransacao.totalAmount,
      orderId: resultadoTransacao.id,
      nomeOrganizador: rifa.owner.name,
    })
    manualPixPayload = pixCriador.payload
    manualPixQrCode = pixCriador.qrCodeImage
  }

  return {
    ...resultadoTransacao,
    manualPixPayload,
    manualPixQrCode,
  }
}

/**
 * Confirma definitivamente o pagamento de um pedido ("quem paga primeiro leva").
 * - Trava as cotas como PAID atribuindo confirmedOrderId ao comprador vencedor.
 * - Marca automaticamente como SUPERSEDED todos os outros pedidos de pré-compra
 *   concorrentes que disputavam qualquer uma dessas cotas.
 */
export async function confirmarPagamentoPedido(orderId: string) {
  const agora = new Date()

  const pedidoInicial = await prisma.order.findUnique({
    where: { id: orderId },
    select: { id: true, raffleId: true },
  })

  if (!pedidoInicial) {
    throw new Error('Pedido não encontrado.')
  }

  await sincronizarExpiracoesRifa(pedidoInicial.raffleId, { force: true })

  const resultado = await prisma.$transaction(async (tx) => {
    const pedido = await tx.order.findUnique({
      where: { id: orderId },
      include: {
        orderTickets: {
          include: {
            ticket: true,
          },
        },
      },
    })

    if (!pedido) {
      throw new Error('Pedido não encontrado.')
    }

    // Idempotência: se o pedido já foi confirmado antes, apenas retorna sucesso
    if (pedido.status === OrderStatus.PAID) {
      return { orderId: pedido.id, status: pedido.status, alreadyPaid: true }
    }

    if (pedido.status === OrderStatus.EXPIRED) {
      throw new Error('O prazo de 5 minutos desta pré-compra expirou.')
    }

    if (
      pedido.status === OrderStatus.SUPERSEDED ||
      pedido.status === OrderStatus.REJECTED
    ) {
      throw new Error('Este pedido não pode mais ser confirmado.')
    }

    if (
      pedido.status === OrderStatus.PENDING &&
      pedido.expiresAt <= agora
    ) {
      await tx.order.update({
        where: { id: pedido.id },
        data: { status: OrderStatus.EXPIRED },
      })
      throw new Error('O prazo de 5 minutos desta pré-compra expirou.')
    }

    const ticketIds = pedido.orderTickets.map((link) => link.ticketId)

    // Verifica atomicamente se algum outro comprador já pagou qualquer uma dessas cotas primeiro
    const cotasJaConfirmadasPorOutro = pedido.orderTickets.filter(
      (link) =>
        link.ticket.status === TicketStatus.PAID &&
        link.ticket.confirmedOrderId !== pedido.id
    )

    if (cotasJaConfirmadasPorOutro.length > 0) {
      await tx.order.update({
        where: { id: pedido.id },
        data: { status: OrderStatus.SUPERSEDED },
      })
      throw new Error(
        `Outro comprador concluiu o pagamento primeiro para: ${cotasJaConfirmadasPorOutro
          .map((l) => l.ticket.code)
          .join(', ')}.`
      )
    }

    // 1. Confirma definitivamente o comprador vencedor nos slots das cotas
    await tx.ticket.updateMany({
      where: { id: { in: ticketIds } },
      data: {
        status: TicketStatus.PAID,
        confirmedOrderId: pedido.id,
        reservedUntil: null,
      },
    })

    // 2. Marca o pedido vencedor como PAID
    await tx.order.update({
      where: { id: pedido.id },
      data: { status: OrderStatus.PAID },
    })

    // 3. Localiza e encerra como SUPERSEDED todas as outras pré-compras concorrentes
    const concorrentes = await tx.order.findMany({
      where: {
        id: { not: pedido.id },
        raffleId: pedido.raffleId,
        status: { in: [OrderStatus.PENDING, OrderStatus.AWAITING_APPROVAL] },
        orderTickets: {
          some: { ticketId: { in: ticketIds } },
        },
      },
      select: { id: true },
    })

    if (concorrentes.length > 0) {
      await tx.order.updateMany({
        where: { id: { in: concorrentes.map((c) => c.id) } },
        data: { status: OrderStatus.SUPERSEDED },
      })
    }

    return {
      orderId: pedido.id,
      status: OrderStatus.PAID,
      alreadyPaid: false,
      supersededCount: concorrentes.length,
    }
  })

  invalidarCacheCartela(pedidoInicial.raffleId)
  return resultado
}

/**
 * Retorna o estado atualizado da cartela de uma rifa com otimização single-flight + micro-cache
 * (absorve picos de milhares de visitantes sem disparar consultas redundantes ao PostgreSQL,
 * invalidando imediatamente caso exista qualquer pré-compra de 5 minutos vencida).
 */
export async function obterCartelaPublica(
  raffleId: string,
  opcoes: { bypassCache?: boolean } = {}
): Promise<CotaPublicaView[]> {
  const estado = obterEstadoCartela()
  const agoraMs = Date.now()

  if (!opcoes.bypassCache) {
    const cache = estado.cacheCartela.get(raffleId)
    if (cache) {
      const idadeMs = agoraMs - cache.cachedAtMs
      const temCotaVencidaNoCache =
        cache.earliestReservedUntilMs !== null &&
        agoraMs >= cache.earliestReservedUntilMs

      if (idadeMs < BOARD_CACHE_TTL_MS && !temCotaVencidaNoCache) {
        return cache.tickets
      }
    }

    // Se outra requisição simultânea já está carregando a mesma cartela, compartilha a consulta
    const leituraAtiva = estado.leituraEmAndamento.get(raffleId)
    if (leituraAtiva) {
      return leituraAtiva
    }
  }

  const carregar = (async () => {
    await sincronizarExpiracoesRifa(raffleId, { force: opcoes.bypassCache })
    const agora = new Date()

    const cotas = await prisma.ticket.findMany({
      where: { raffleId },
      orderBy: { code: 'asc' },
      include: {
        confirmedOrder: {
          select: { buyerName: true },
        },
        orderLinks: {
          where: {
            order: {
              OR: [
                { status: OrderStatus.AWAITING_APPROVAL },
                { status: OrderStatus.PENDING, expiresAt: { gt: agora } },
              ],
            },
          },
          select: { orderId: true },
        },
      },
    })

    let earliestReservedUntilMs: number | null = null
    const view: CotaPublicaView[] = cotas.map((cota) => {
      const reservedUntilIso =
        cota.status === TicketStatus.RESERVED && cota.reservedUntil
          ? cota.reservedUntil.toISOString()
          : null

      if (cota.status === TicketStatus.RESERVED && cota.reservedUntil) {
        const ms = cota.reservedUntil.getTime()
        if (earliestReservedUntilMs === null || ms < earliestReservedUntilMs) {
          earliestReservedUntilMs = ms
        }
      }

      return {
        id: cota.id,
        code: cota.code,
        status: cota.status,
        confirmedBuyerName:
          cota.status === TicketStatus.PAID && cota.confirmedOrder
            ? formatarNomePublicoComprador(cota.confirmedOrder.buyerName)
            : null,
        prePurchaseCount:
          cota.status === TicketStatus.RESERVED ? cota.orderLinks.length : 0,
        reservedUntil: reservedUntilIso,
      }
    })

    estado.proximoVencimentoConhecidoMs.set(raffleId, earliestReservedUntilMs)
    estado.cacheCartela.set(raffleId, {
      tickets: view,
      cachedAtMs: Date.now(),
      earliestReservedUntilMs,
    })

    return view
  })().finally(() => {
    estado.leituraEmAndamento.delete(raffleId)
  })

  if (!opcoes.bypassCache) {
    estado.leituraEmAndamento.set(raffleId, carregar)
  }

  return carregar
}
