import { OrderStatus, PaymentMethod, PaymentStatus } from '@prisma/client'
import { prisma } from '@/server/db'
import {
  confirmarPagamentoPedido,
  sincronizarExpiracoesRifa,
} from '@/server/services/orderService'
import {
  gerarQrCodeDataUrl,
  obterPixGatewayProvider,
} from '@/server/providers/pixProvider'
import { enviarNotificacoesConfirmacaoCompra } from '@/server/services/notificationService'
import { salvarImagemLocal } from '@/server/storage'

/**
 * Inicia (ou recupera de forma idempotente) uma cobrança de Pix Automático
 * para um pedido de pré-compra ainda válido dentro dos 5 minutos.
 */
export async function iniciarPixAutomatico(orderId: string) {
  const pedidoBase = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      raffle: {
        select: {
          id: true,
          title: true,
          paymentMode: true,
          manualPixKey: true,
          owner: { select: { name: true } },
        },
      },
      payment: true,
    },
  })

  if (!pedidoBase) {
    throw new Error('Pedido de pré-compra não encontrado.')
  }

  await sincronizarExpiracoesRifa(pedidoBase.raffleId)

  const pedido = await prisma.order.findUnique({
    where: { id: orderId },
    include: { payment: true },
  })

  if (!pedido) {
    throw new Error('Pedido não encontrado.')
  }

  if (
    pedidoBase.raffle.paymentMode !== 'AUTO' &&
    pedidoBase.raffle.paymentMode !== 'BOTH'
  ) {
    throw new Error('Esta rifa não está configurada para Pix Automático.')
  }

  if (pedido.status === OrderStatus.PAID) {
    throw new Error('Este pedido já foi pago e confirmado.')
  }

  if (pedido.status === OrderStatus.EXPIRED) {
    throw new Error('O prazo de 5 minutos desta pré-compra expirou.')
  }

  if (
    pedido.status === OrderStatus.SUPERSEDED ||
    pedido.status === OrderStatus.REJECTED
  ) {
    throw new Error('Este pedido não está mais disponível para pagamento.')
  }

  const provedor = obterPixGatewayProvider()

  // Reutiliza cobrança Pix automática já gerada para este mesmo pedido
  if (
    pedido.payment &&
    pedido.payment.method === PaymentMethod.AUTO_PIX &&
    pedido.payment.providerRef &&
    pedido.payment.qrCodePayload
  ) {
    const qrCodeImage = await gerarQrCodeDataUrl(pedido.payment.qrCodePayload)
    return {
      orderId: pedido.id,
      paymentId: pedido.payment.id,
      providerRef: pedido.payment.providerRef,
      qrCodePayload: pedido.payment.qrCodePayload,
      qrCodeImage,
      amount: Number(pedido.totalAmount),
      expiresAt: pedido.expiresAt.toISOString(),
      isSimulated: provedor.isSimulated,
    }
  }

  const cobranca = await provedor.criarCobrancaPix({
    orderId: pedido.id,
    amount: Number(pedido.totalAmount),
    description: `RifaTudo - ${pedidoBase.raffle.title}`,
    pixKey: pedidoBase.raffle.manualPixKey,
    merchantName: pedidoBase.raffle.owner.name,
  })

  // Cria ou substitui o registro de pagamento vinculado ao pedido
  const payment = await prisma.payment.upsert({
    where: { orderId: pedido.id },
    create: {
      orderId: pedido.id,
      method: PaymentMethod.AUTO_PIX,
      providerRef: cobranca.providerRef,
      qrCodePayload: cobranca.qrCodePayload,
      status: PaymentStatus.PENDING,
    },
    update: {
      method: PaymentMethod.AUTO_PIX,
      providerRef: cobranca.providerRef,
      qrCodePayload: cobranca.qrCodePayload,
      status: PaymentStatus.PENDING,
    },
  })

  return {
    orderId: pedido.id,
    paymentId: payment.id,
    providerRef: cobranca.providerRef,
    qrCodePayload: cobranca.qrCodePayload,
    qrCodeImage: cobranca.qrCodeImage,
    amount: Number(pedido.totalAmount),
    expiresAt: pedido.expiresAt.toISOString(),
    isSimulated: cobranca.isSimulated,
  }
}

/**
 * Recebe e salva o comprovante de Pix Manual enviado pelo comprador,
 * movendo o pedido para AWAITING_APPROVAL para conferência no painel do organizador.
 */
export async function enviarComprovantePixManual({
  orderId,
  mimeType,
  dataBase64,
}: {
  orderId: string
  mimeType: string
  dataBase64: string
}) {
  const pedidoBase = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      raffle: { select: { id: true, paymentMode: true } },
    },
  })

  if (!pedidoBase) {
    throw new Error('Pedido de pré-compra não encontrado.')
  }

  await sincronizarExpiracoesRifa(pedidoBase.raffleId)

  const pedido = await prisma.order.findUnique({
    where: { id: orderId },
  })

  if (!pedido) {
    throw new Error('Pedido não encontrado.')
  }

  if (
    pedidoBase.raffle.paymentMode !== 'MANUAL' &&
    pedidoBase.raffle.paymentMode !== 'BOTH'
  ) {
    throw new Error('Esta rifa não aceita comprovante de Pix Manual.')
  }

  if (pedido.status === OrderStatus.PAID) {
    throw new Error('Este pedido já está confirmado como pago.')
  }

  if (pedido.status === OrderStatus.EXPIRED) {
    throw new Error('O prazo de 5 minutos desta pré-compra expirou.')
  }

  if (
    pedido.status === OrderStatus.SUPERSEDED ||
    pedido.status === OrderStatus.REJECTED
  ) {
    throw new Error('Este pedido foi encerrado porque outra pessoa pagou primeiro ou foi recusado.')
  }

  const upload = await salvarImagemLocal({
    mimeType,
    dataBase64,
    pasta: 'receipts',
  })

  await prisma.$transaction(async (tx) => {
    await tx.payment.upsert({
      where: { orderId: pedido.id },
      create: {
        orderId: pedido.id,
        method: PaymentMethod.MANUAL_PIX,
        receiptUrl: upload.url,
        status: PaymentStatus.PENDING,
      },
      update: {
        method: PaymentMethod.MANUAL_PIX,
        receiptUrl: upload.url,
        status: PaymentStatus.PENDING,
      },
    })

    await tx.order.update({
      where: { id: pedido.id },
      data: { status: OrderStatus.AWAITING_APPROVAL },
    })
  })

  return {
    orderId: pedido.id,
    status: OrderStatus.AWAITING_APPROVAL,
    receiptUrl: upload.url,
  }
}

/**
 * Processa notificação (webhook) do gateway de Pix Automático de forma idempotente.
 * Aplica atomicamente a regra "quem paga primeiro leva".
 */
export async function processarWebhookPix({
  providerRef,
  eventStatus,
}: {
  providerRef: string
  eventStatus: 'CONFIRMED' | 'REJECTED'
}) {
  const payment = await prisma.payment.findUnique({
    where: { providerRef },
    include: { order: { select: { id: true, raffleId: true } } },
  })

  if (!payment) {
    throw new Error('Cobrança Pix não encontrada para este identificador.')
  }

  if (eventStatus === 'REJECTED') {
    await prisma.$transaction(async (tx) => {
      await tx.payment.update({
        where: { id: payment.id },
        data: { status: PaymentStatus.REJECTED },
      })
      await tx.order.update({
        where: { id: payment.orderId },
        data: { status: OrderStatus.REJECTED },
      })
    })
    await sincronizarExpiracoesRifa(payment.order.raffleId)
    return { orderId: payment.orderId, status: OrderStatus.REJECTED }
  }

  // Tenta efetivar o pedido atomicamente ("quem paga primeiro leva")
  try {
    const resultado = await confirmarPagamentoPedido(payment.orderId)

    await prisma.payment.update({
      where: { id: payment.id },
      data: {
        status: PaymentStatus.CONFIRMED,
        confirmedAt: payment.confirmedAt ?? new Date(),
      },
    })

    // Dispara e-mail imediato de confirmação e agenda aviso para a data do sorteio
    if (!resultado.alreadyPaid) {
      await enviarNotificacoesConfirmacaoCompra(payment.orderId)
    }

    return resultado
  } catch (erro) {
    // Se outro comprador pagou primeiro ou expirou, reflete o status rejeitado no Payment
    await prisma.payment.update({
      where: { id: payment.id },
      data: { status: PaymentStatus.REJECTED },
    })
    throw erro
  }
}

/**
 * Aprovação manual de comprovante pelo organizador da rifa.
 * Confirma definitivamente o comprador no slot e encerra concorrentes como SUPERSEDED.
 */
export async function aprovarComprovanteManual({
  ownerId,
  raffleId,
  orderId,
}: {
  ownerId: string
  raffleId: string
  orderId: string
}) {
  const pedido = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      raffle: { select: { id: true, ownerId: true } },
      payment: true,
    },
  })

  if (!pedido || pedido.raffleId !== raffleId) {
    throw new Error('Pedido não encontrado nesta rifa.')
  }

  if (pedido.raffle.ownerId !== ownerId) {
    throw new Error('Você não tem permissão para aprovar pagamentos desta rifa.')
  }

  const resultado = await confirmarPagamentoPedido(pedido.id)

  await prisma.payment.upsert({
    where: { orderId: pedido.id },
    create: {
      orderId: pedido.id,
      method: PaymentMethod.MANUAL_PIX,
      status: PaymentStatus.CONFIRMED,
      confirmedAt: new Date(),
    },
    update: {
      status: PaymentStatus.CONFIRMED,
      confirmedAt: new Date(),
    },
  })

  // Dispara e-mail imediato de confirmação e agenda aviso para a data do sorteio
  if (!resultado.alreadyPaid) {
    await enviarNotificacoesConfirmacaoCompra(pedido.id)
  }

  return resultado
}

/**
 * Recusa um comprovante manual e libera a cota caso não haja outros interessados ativos.
 */
export async function recusarComprovanteManual({
  ownerId,
  raffleId,
  orderId,
}: {
  ownerId: string
  raffleId: string
  orderId: string
}) {
  const pedido = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      raffle: { select: { id: true, ownerId: true } },
    },
  })

  if (!pedido || pedido.raffleId !== raffleId) {
    throw new Error('Pedido não encontrado nesta rifa.')
  }

  if (pedido.raffle.ownerId !== ownerId) {
    throw new Error('Você não tem permissão para recusar pagamentos desta rifa.')
  }

  if (pedido.status === OrderStatus.PAID) {
    throw new Error('Não é possível recusar um pedido que já foi confirmado como pago.')
  }

  await prisma.$transaction(async (tx) => {
    await tx.order.update({
      where: { id: pedido.id },
      data: { status: OrderStatus.REJECTED },
    })

    await tx.payment.updateMany({
      where: { orderId: pedido.id },
      data: { status: PaymentStatus.REJECTED },
    })
  })

  // Libera cotas que não possuam mais nenhum outro interessado ativo em pré-compra
  await sincronizarExpiracoesRifa(raffleId)

  return { orderId: pedido.id, status: OrderStatus.REJECTED }
}
