import crypto from 'node:crypto'
import { OrderStatus, RaffleStatus, TicketStatus } from '@prisma/client'
import { prisma } from '@/server/db'
import {
  formatarNomePublicoComprador,
  invalidarCacheCartela,
  sincronizarExpiracoesRifa,
} from '@/server/services/orderService'
import { enviarNotificacoesResultadoSorteio } from '@/server/services/notificationService'

export interface ParticipanteElegivelSorteio {
  ticketId: string
  code: string
  buyerDisplayName: string
}

export interface ResultadoSorteioView {
  raffleId: string
  raffleTitle: string
  winnerCode: string
  winnerDisplayName: string
  winnerFullName?: string
  winnerPhone?: string | null
  eligibleCount: number
  auditHash: string
  drawnAt: string
  participants: ParticipanteElegivelSorteio[]
}

/**
 * Executa o sorteio oficial da rifa no servidor utilizando crypto.randomInt
 * (geração criptograficamente segura impossível de manipular pelo navegador).
 * - Valida propriedade do organizador e exige ao menos 1 cota PAID.
 * - Registra trilha imutável DrawAudit com hash SHA-256.
 * - Marca a rifa como COMPLETED, encerra pré-compras restantes e envia e-mails de resultado.
 */
export async function executarSorteioRifa({
  ownerId,
  raffleId,
}: {
  ownerId: string
  raffleId: string
}): Promise<ResultadoSorteioView> {
  const rifa = await prisma.raffle.findUnique({
    where: { id: raffleId },
    include: { drawAudit: true },
  })

  if (!rifa) {
    throw new Error('Rifa não encontrada.')
  }

  if (rifa.ownerId !== ownerId) {
    throw new Error('Somente o organizador da rifa pode realizar o sorteio.')
  }

  if (rifa.status === RaffleStatus.COMPLETED || rifa.drawAudit) {
    throw new Error('O sorteio desta rifa já foi realizado anteriormente.')
  }

  if (rifa.status !== RaffleStatus.ACTIVE) {
    throw new Error('Apenas rifas publicadas (ativas) podem ser sorteadas.')
  }

  // Sincroniza expirações pendentes antes de congelar a lista oficial de participantes
  await sincronizarExpiracoesRifa(rifa.id, { force: true })

  const resultado = await prisma.$transaction(async (tx) => {
    // Revalida atomicamente que o sorteio ainda não foi gravado por outra requisição paralela
    const auditoriaExistente = await tx.drawAudit.findUnique({
      where: { raffleId: rifa.id },
    })
    if (auditoriaExistente) {
      throw new Error('O sorteio desta rifa já foi realizado anteriormente.')
    }

    // Lista determinística de todas as cotas PAGAS elegíveis ao sorteio
    const cotasPagas = await tx.ticket.findMany({
      where: {
        raffleId: rifa.id,
        status: TicketStatus.PAID,
      },
      orderBy: { code: 'asc' },
      include: {
        confirmedOrder: {
          select: {
            buyerName: true,
            buyerPhone: true,
          },
        },
      },
    })

    if (cotasPagas.length === 0) {
      throw new Error(
        'É necessário ter pelo menos 1 cota paga e confirmada para realizar o sorteio.'
      )
    }

    // Seleção criptograficamente segura no servidor
    const indiceVencedor = crypto.randomInt(0, cotasPagas.length)
    const cotaVencedora = cotasPagas[indiceVencedor]
    const drawnAt = new Date()
    const salt = crypto.randomBytes(16).toString('hex')

    // Gera hash SHA-256 de auditoria vinculando rifa, lista elegível, vencedor e instante exato
    const payloadAuditoria = JSON.stringify({
      raffleId: rifa.id,
      eligibleCount: cotasPagas.length,
      codes: cotasPagas.map((c) => c.code),
      winnerTicketId: cotaVencedora.id,
      winnerCode: cotaVencedora.code,
      drawnAt: drawnAt.toISOString(),
      salt,
    })

    const auditHash = crypto
      .createHash('sha256')
      .update(payloadAuditoria)
      .digest('hex')

    // Persiste o registro de auditoria imutável
    await tx.drawAudit.create({
      data: {
        raffleId: rifa.id,
        winnerTicketId: cotaVencedora.id,
        eligibleCount: cotasPagas.length,
        auditHash,
        drawnAt,
      },
    })

    // Encerra a rifa como COMPLETED e libera eventuais pré-compras não concluídas
    await tx.raffle.update({
      where: { id: rifa.id },
      data: { status: RaffleStatus.COMPLETED },
    })

    await tx.order.updateMany({
      where: {
        raffleId: rifa.id,
        status: { in: [OrderStatus.PENDING, OrderStatus.AWAITING_APPROVAL] },
      },
      data: { status: OrderStatus.EXPIRED },
    })

    await tx.ticket.updateMany({
      where: {
        raffleId: rifa.id,
        status: TicketStatus.RESERVED,
      },
      data: {
        status: TicketStatus.AVAILABLE,
        reservedUntil: null,
      },
    })

    const nomeCompleto = cotaVencedora.confirmedOrder?.buyerName || 'Participante'

    return {
      raffleId: rifa.id,
      raffleTitle: rifa.title,
      winnerCode: cotaVencedora.code,
      winnerDisplayName: formatarNomePublicoComprador(nomeCompleto),
      winnerFullName: nomeCompleto,
      winnerPhone: cotaVencedora.confirmedOrder?.buyerPhone ?? null,
      eligibleCount: cotasPagas.length,
      auditHash,
      drawnAt: drawnAt.toISOString(),
      participants: cotasPagas.map((c) => ({
        ticketId: c.id,
        code: c.code,
        buyerDisplayName: formatarNomePublicoComprador(
          c.confirmedOrder?.buyerName || 'Participante'
        ),
      })),
    }
  })

  // Invalida o cache público da cartela após encerrar o sorteio
  invalidarCacheCartela(rifa.id)

  // Dispara os e-mails oficiais de resultado do sorteio aos participantes e ganhador
  await enviarNotificacoesResultadoSorteio(rifa.id)

  return resultado
}
