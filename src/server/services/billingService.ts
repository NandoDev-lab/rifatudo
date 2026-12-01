import crypto from 'node:crypto'
import {
  BoardType,
  PlanTier,
  PlatformChargeStatus,
  PlatformChargeType,
  Prisma,
  RaffleStatus,
} from '@prisma/client'
import { prisma } from '@/server/db'
import {
  gerarPayloadPixEmv,
  gerarQrCodeDataUrl,
} from '@/server/providers/pixProvider'

// Regras de negócio oficiais de cotas e monetização do RifaTudo
export const LIMITE_GRATUITO_COTAS = 10 // Até 10 cotas na cartela: 100% gratuito em rifas ilimitadas
export const PASSO_COTAS = 10 // Cotas numéricas sempre em múltiplos de 10 (10, 20, 30... 100)
export const MAX_COTAS_CARTELA = 100 // Limite máximo de números/cotas por cartela
export const VALOR_POR_BLOCO_10_COTAS = 5.0 // R$ 5,00 por cada bloco adicional de +10 cotas acima de 10
export const PLANO_PRO_VALOR = 49.9 // R$ 49,90/mês liberando até 100 cotas em rifas ilimitadas
const PLANO_PRO_DURACAO_DIAS = 30

export interface StatusPlanoUsuario {
  planTier: PlanTier
  isProActive: boolean
  planExpiresAt: string | null
}

/**
 * Calcula o valor de expansão para uma quantidade de cotas extras (R$ 5,00 a cada +10 cotas).
 */
export function calcularValorExpansaoCotas(cotasExtras: number): number {
  if (cotasExtras <= 0) return 0
  const blocos = Math.ceil(cotasExtras / PASSO_COTAS)
  return Number((blocos * VALOR_POR_BLOCO_10_COTAS).toFixed(2))
}

/**
 * Calcula o valor para publicar uma rifa fora do Plano Pro:
 * - Até 10 cotas: R$ 0,00 (gratuito em rifas ilimitadas).
 * - De 20 a 100 cotas: R$ 5,00 por cada bloco de +10 cotas extras além das 10 gratuitas.
 */
export function calcularValorPublicacaoRifa(totalTickets: number): number {
  if (totalTickets <= LIMITE_GRATUITO_COTAS) return 0
  return calcularValorExpansaoCotas(totalTickets - LIMITE_GRATUITO_COTAS)
}

/**
 * Consulta o status atual da assinatura do organizador no PostgreSQL.
 */
export async function obterStatusPlanoUsuario(
  userId: string
): Promise<StatusPlanoUsuario> {
  const usuario = await prisma.user.findUnique({
    where: { id: userId },
    select: { planTier: true, planExpiresAt: true },
  })

  const agora = new Date()
  const isProActive = Boolean(
    usuario &&
      usuario.planTier === PlanTier.PRO &&
      usuario.planExpiresAt &&
      usuario.planExpiresAt > agora
  )

  return {
    planTier: isProActive ? PlanTier.PRO : PlanTier.FREE,
    isProActive,
    planExpiresAt:
      isProActive && usuario?.planExpiresAt
        ? usuario.planExpiresAt.toISOString()
        : null,
  }
}

/**
 * Verifica se o organizador pode publicar a rifa sem pagamento adicional:
 * - Até 10 cotas: sempre gratuito (rifas ilimitadas);
 * - Acima de 10 cotas: requer Plano Pro ativo ou pagamento da expansão já quitado.
 */
export async function usuarioPodePublicarRifa(
  userId: string,
  totalTickets: number,
  rafflePublicationPaid: boolean
): Promise<boolean> {
  if (totalTickets <= LIMITE_GRATUITO_COTAS) return true
  if (rafflePublicationPaid) return true
  const plano = await obterStatusPlanoUsuario(userId)
  return plano.isProActive
}

/**
 * Adiciona novas cotas numéricas (em blocos de 10 até o máximo de 100) dentro de uma transação Prisma,
 * preservando o padrão de formatação dos códigos já existentes na rifa.
 */
export async function adicionarCotasNumericasNaTransacao(
  tx: Prisma.TransactionClient,
  raffleId: string,
  extraTickets: number
): Promise<{ novoTotal: number; codigosAdicionados: string[] }> {
  const rifa = await tx.raffle.findUnique({
    where: { id: raffleId },
    include: {
      tickets: {
        select: { code: true },
      },
    },
  })

  if (!rifa) {
    throw new Error('Rifa não encontrada para expansão.')
  }

  if (rifa.boardType !== BoardType.NUMBERS) {
    throw new Error('A expansão automática de +10 números está disponível para Cartela de Números.')
  }

  if (rifa.status === RaffleStatus.COMPLETED) {
    throw new Error('Não é possível adicionar cotas a uma rifa que já foi sorteada.')
  }

  if (extraTickets < PASSO_COTAS || extraTickets % PASSO_COTAS !== 0) {
    throw new Error('O aumento de cotas deve ser sempre de 10 em 10.')
  }

  const novoTotal = rifa.totalTickets + extraTickets
  if (novoTotal > MAX_COTAS_CARTELA) {
    throw new Error(
      `O limite máximo da cartela é de ${MAX_COTAS_CARTELA} números (restam ${
        MAX_COTAS_CARTELA - rifa.totalTickets
      } disponíveis para expandir).`
    )
  }

  // Descobre o maior número já existente e o tamanho de padding (padrão 3 dígitos: "001".."100")
  let maiorNumero = 0
  let padLength = 3
  for (const t of rifa.tickets) {
    const n = Number.parseInt(t.code, 10)
    if (Number.isFinite(n) && n > maiorNumero) {
      maiorNumero = n
    }
    if (t.code.length === 2 && maiorNumero < 100) {
      padLength = 2
    }
  }

  const codigosExistentes = new Set(rifa.tickets.map((t) => t.code))
  const codigosAdicionados: string[] = []

  for (let i = 1; i <= extraTickets; i++) {
    const proximoNumero = maiorNumero + i
    const codigo = String(proximoNumero).padStart(padLength, '0')
    if (!codigosExistentes.has(codigo)) {
      codigosAdicionados.push(codigo)
    }
  }

  await tx.ticket.createMany({
    data: codigosAdicionados.map((code) => ({
      raffleId: rifa.id,
      code,
    })),
  })

  await tx.raffle.update({
    where: { id: rifa.id },
    data: {
      totalTickets: novoTotal,
      publicationPaid: true,
    },
  })

  return { novoTotal, codigosAdicionados }
}

/**
 * Cria uma cobrança Pix da plataforma:
 * - SINGLE_RAFFLE: libera publicação de rifa com 20..100 cotas (R$ 5,00 por bloco de +10 extras)
 * - EXPAND_TICKETS: adiciona +10 (ou múltiplo de 10) cotas em rifa existente até o máximo de 100
 * - PRO_PLAN: ativa Plano Organizador Pro (R$ 49,90 / 30 dias) liberando até 100 cotas em rifas ilimitadas
 */
export async function criarCobrancaPlataforma({
  userId,
  chargeType,
  raffleId,
  extraTickets = 0,
}: {
  userId: string
  chargeType: PlatformChargeType
  raffleId?: string
  extraTickets?: number
}) {
  let amount = PLANO_PRO_VALOR
  let cotasExtrasGravadas = 0

  if (chargeType === PlatformChargeType.SINGLE_RAFFLE) {
    if (!raffleId) {
      throw new Error('Informe qual rifa será liberada.')
    }
    const rifa = await prisma.raffle.findUnique({
      where: { id: raffleId },
      select: { id: true, ownerId: true, totalTickets: true, publicationPaid: true },
    })
    if (!rifa || rifa.ownerId !== userId) {
      throw new Error('Rifa não encontrada ou sem permissão.')
    }
    if (rifa.totalTickets <= LIMITE_GRATUITO_COTAS || rifa.publicationPaid) {
      throw new Error('Esta rifa já está liberada para publicação gratuita.')
    }
    cotasExtrasGravadas = rifa.totalTickets - LIMITE_GRATUITO_COTAS
    amount = calcularValorPublicacaoRifa(rifa.totalTickets)
  } else if (chargeType === PlatformChargeType.EXPAND_TICKETS) {
    if (!raffleId) {
      throw new Error('Informe a rifa que receberá as novas cotas.')
    }
    if (extraTickets < PASSO_COTAS || extraTickets % PASSO_COTAS !== 0) {
      throw new Error('Escolha um acréscimo em múltiplos de 10 cotas.')
    }
    const rifa = await prisma.raffle.findUnique({
      where: { id: raffleId },
      select: {
        id: true,
        ownerId: true,
        boardType: true,
        totalTickets: true,
        status: true,
      },
    })
    if (!rifa || rifa.ownerId !== userId) {
      throw new Error('Rifa não encontrada ou sem permissão.')
    }
    if (rifa.boardType !== BoardType.NUMBERS) {
      throw new Error('A adição de +10 cotas é aplicável à Cartela de Números.')
    }
    if (rifa.status === RaffleStatus.COMPLETED) {
      throw new Error('Não é possível expandir uma rifa já sorteada.')
    }
    if (rifa.totalTickets + extraTickets > MAX_COTAS_CARTELA) {
      throw new Error(`A cartela pode ter no máximo ${MAX_COTAS_CARTELA} números.`)
    }

    cotasExtrasGravadas = extraTickets
    amount = calcularValorExpansaoCotas(extraTickets)
  } else if (raffleId) {
    // Plano Pro opcionalmente vinculado a uma rifa em rascunho ou expansão pendente
    const rifa = await prisma.raffle.findUnique({
      where: { id: raffleId },
      select: { id: true, ownerId: true, totalTickets: true },
    })
    if (!rifa || rifa.ownerId !== userId) {
      throw new Error('Rifa vinculada inválida.')
    }
    if (extraTickets > 0) {
      if (
        extraTickets % PASSO_COTAS !== 0 ||
        rifa.totalTickets + extraTickets > MAX_COTAS_CARTELA
      ) {
        throw new Error(`Expansão inválida (máximo ${MAX_COTAS_CARTELA} números).`)
      }
      cotasExtrasGravadas = extraTickets
    }
  }

  const providerRef = `plat_sim_${crypto.randomBytes(8).toString('hex')}`

  const qrCodePayload = gerarPayloadPixEmv({
    chavePix: 'financeiro@rifatudo.com.br',
    valor: amount,
    txid: `PL${providerRef.slice(-10).toUpperCase()}`,
    recebedor: 'RIFATUDO PLATAFORMA',
  })

  const qrCodeImage = await gerarQrCodeDataUrl(qrCodePayload)

  const charge = await prisma.platformCharge.create({
    data: {
      userId,
      raffleId: raffleId || null,
      chargeType,
      extraTickets: cotasExtrasGravadas,
      amount: new Prisma.Decimal(amount.toFixed(2)),
      status: PlatformChargeStatus.PENDING,
      providerRef,
      qrCodePayload,
    },
  })

  return {
    id: charge.id,
    chargeType: charge.chargeType,
    raffleId: charge.raffleId,
    extraTickets: charge.extraTickets,
    amount,
    status: charge.status,
    providerRef: charge.providerRef,
    qrCodePayload: charge.qrCodePayload,
    qrCodeImage,
    isSimulated: (process.env.PIX_GATEWAY_PROVIDER || 'simulator') === 'simulator',
  }
}

/**
 * Efetiva uma cobrança da plataforma (botão simulador local ou webhook real):
 * - SINGLE_RAFFLE: marca publicationPaid = true e publica a rifa para ACTIVE;
 * - EXPAND_TICKETS: gera atomicamente as +10 (ou múltiplo de 10) novas cotas no banco;
 * - PRO_PLAN: ativa Plano Pro por 30 dias, publica eventual rifa e/ou aplica expansão pendente.
 */
export async function confirmarCobrancaPlataforma({
  userId,
  chargeId,
}: {
  userId: string
  chargeId: string
}) {
  const cobranca = await prisma.platformCharge.findUnique({
    where: { id: chargeId },
    include: {
      user: { select: { id: true, planTier: true, planExpiresAt: true } },
      raffle: {
        select: {
          id: true,
          slug: true,
          status: true,
          totalTickets: true,
          paymentMode: true,
          manualPixKey: true,
        },
      },
    },
  })

  if (!cobranca || cobranca.userId !== userId) {
    throw new Error('Cobrança não encontrada.')
  }

  if (cobranca.status === PlatformChargeStatus.PAID) {
    return {
      chargeId: cobranca.id,
      chargeType: cobranca.chargeType,
      alreadyPaid: true,
      publishedRaffleSlug: cobranca.raffle?.slug ?? null,
      newTotalTickets: cobranca.raffle?.totalTickets ?? null,
      planExpiresAt: null,
    }
  }

  const agora = new Date()

  return prisma.$transaction(async (tx) => {
    await tx.platformCharge.update({
      where: { id: cobranca.id },
      data: {
        status: PlatformChargeStatus.PAID,
        paidAt: agora,
      },
    })

    let planExpiresAtIso: string | null = null
    if (cobranca.chargeType === PlatformChargeType.PRO_PLAN) {
      const base =
        cobranca.user.planExpiresAt && cobranca.user.planExpiresAt > agora
          ? cobranca.user.planExpiresAt
          : agora
      const novoVencimento = new Date(
        base.getTime() + PLANO_PRO_DURACAO_DIAS * 24 * 60 * 60 * 1000
      )

      await tx.user.update({
        where: { id: cobranca.userId },
        data: {
          planTier: PlanTier.PRO,
          planExpiresAt: novoVencimento,
        },
      })
      planExpiresAtIso = novoVencimento.toISOString()
    }

    let publishedRaffleSlug: string | null = null
    let newTotalTickets: number | null = null

    if (cobranca.raffle && cobranca.raffle.status !== RaffleStatus.COMPLETED) {
      // Se for expansão de cotas (ou Pro contratado durante tentativa de expansão)
      if (
        cobranca.chargeType === PlatformChargeType.EXPAND_TICKETS ||
        (cobranca.chargeType === PlatformChargeType.PRO_PLAN &&
          cobranca.extraTickets > 0)
      ) {
        const exp = await adicionarCotasNumericasNaTransacao(
          tx,
          cobranca.raffle.id,
          cobranca.extraTickets
        )
        newTotalTickets = exp.novoTotal
        publishedRaffleSlug = cobranca.raffle.slug
      } else {
        // Libera publicação da rifa em rascunho (acima de 10 cotas)
        const exigePixManual =
          cobranca.raffle.paymentMode === 'MANUAL' ||
          cobranca.raffle.paymentMode === 'BOTH'
        const podeAtivarAgora =
          !exigePixManual || Boolean(cobranca.raffle.manualPixKey)

        const atualizada = await tx.raffle.update({
          where: { id: cobranca.raffle.id },
          data: {
            publicationPaid: true,
            ...(podeAtivarAgora ? { status: RaffleStatus.ACTIVE } : {}),
          },
        })
        publishedRaffleSlug = atualizada.slug
        newTotalTickets = atualizada.totalTickets
      }
    }

    return {
      chargeId: cobranca.id,
      chargeType: cobranca.chargeType,
      alreadyPaid: false,
      planExpiresAt: planExpiresAtIso,
      publishedRaffleSlug,
      newTotalTickets,
    }
  })
}
