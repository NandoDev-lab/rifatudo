import crypto from 'node:crypto'
import {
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

// Valores oficiais dos planos da plataforma RifaTudo
export const PRECO_UNICO_VALOR = 19.9
export const PLANO_PRO_VALOR = 49.9
const PLANO_PRO_DURACAO_DIAS = 30

export interface StatusPlanoUsuario {
  planTier: PlanTier
  isProActive: boolean
  planExpiresAt: string | null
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
 * Verifica se o organizador já tem direito de publicar uma rifa
 * (Plano Pro ativo ou taxa de Preço Único já quitada na rifa).
 */
export async function usuarioPodePublicarRifa(
  userId: string,
  rafflePublicationPaid: boolean
): Promise<boolean> {
  if (rafflePublicationPaid) return true
  const plano = await obterStatusPlanoUsuario(userId)
  return plano.isProActive
}

/**
 * Cria uma cobrança Pix da plataforma (Preço Único R$ 19,90 ou Plano Pro R$ 49,90/mês)
 * retornando BR Code EMV + QR Code escaneável + flag de modo simulador local.
 */
export async function criarCobrancaPlataforma({
  userId,
  chargeType,
  raffleId,
}: {
  userId: string
  chargeType: PlatformChargeType
  raffleId?: string
}) {
  if (chargeType === PlatformChargeType.SINGLE_RAFFLE) {
    if (!raffleId) {
      throw new Error('Informe qual rifa será liberada pelo Preço Único.')
    }
    const rifa = await prisma.raffle.findUnique({
      where: { id: raffleId },
      select: { id: true, ownerId: true, publicationPaid: true },
    })
    if (!rifa || rifa.ownerId !== userId) {
      throw new Error('Rifa não encontrada ou sem permissão.')
    }
    if (rifa.publicationPaid) {
      throw new Error('A publicação desta rifa já foi paga anteriormente.')
    }
  } else if (raffleId) {
    // Valida que a rifa opcional vinculada pertence ao usuário
    const rifa = await prisma.raffle.findUnique({
      where: { id: raffleId },
      select: { id: true, ownerId: true },
    })
    if (!rifa || rifa.ownerId !== userId) {
      throw new Error('Rifa vinculada inválida.')
    }
  }

  const amount =
    chargeType === PlatformChargeType.PRO_PLAN
      ? PLANO_PRO_VALOR
      : PRECO_UNICO_VALOR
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
    amount,
    status: charge.status,
    providerRef: charge.providerRef,
    qrCodePayload: charge.qrCodePayload,
    qrCodeImage,
    isSimulated: (process.env.PIX_GATEWAY_PROVIDER || 'simulator') === 'simulator',
  }
}

/**
 * Efetiva uma cobrança da plataforma (botão simulador em ambiente local ou webhook real):
 * - Marca PlatformCharge como PAID;
 * - Se SINGLE_RAFFLE: marca publicationPaid = true e publica a rifa para ACTIVE;
 * - Se PRO_PLAN: ativa/estende Plano Organizador Pro por 30 dias e publica eventual rifa vinculada.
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
      // Se já tinha Pro ativo, soma 30 dias sobre a data atual de vencimento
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
    if (cobranca.raffle && cobranca.raffle.status !== RaffleStatus.COMPLETED) {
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
    }

    return {
      chargeId: cobranca.id,
      chargeType: cobranca.chargeType,
      alreadyPaid: false,
      planExpiresAt: planExpiresAtIso,
      publishedRaffleSlug,
    }
  })
}
