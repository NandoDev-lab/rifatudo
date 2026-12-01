import {
  EmailNotificationStatus,
  EmailNotificationType,
  OrderStatus,
} from '@prisma/client'
import { prisma } from '@/server/db'
import {
  enviarEmailSmtp,
  montarLayoutEmailHtml,
} from '@/server/providers/emailProvider'

// Base URL usada nos botões dos e-mails enviados
function obterBaseUrl(): string {
  return (
    process.env.NEXTAUTH_URL?.replace(/\/+$/, '') || 'http://localhost:3000'
  )
}

function formatarReal(valor: number): string {
  return valor.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  })
}

function formatarDataBr(data: Date | null): string {
  if (!data) return 'A definir pelo organizador'
  return data.toLocaleDateString('pt-BR', { timeZone: 'UTC' })
}

/**
 * Executa o envio de um registro específico da tabela EmailNotification
 * atualizando status (SENT/FAILED), tentativas e timestamp.
 */
async function despacharRegistroEmail(notificationId: string): Promise<boolean> {
  const registro = await prisma.emailNotification.findUnique({
    where: { id: notificationId },
  })

  if (!registro || registro.status === EmailNotificationStatus.SENT) {
    return false
  }

  try {
    await enviarEmailSmtp({
      to: registro.recipientEmail,
      subject: registro.subject,
      html: registro.htmlBody,
    })

    await prisma.emailNotification.update({
      where: { id: registro.id },
      data: {
        status: EmailNotificationStatus.SENT,
        sentAt: new Date(),
        attempts: { increment: 1 },
        errorMessage: null,
      },
    })

    return true
  } catch (erro) {
    const mensagem =
      erro instanceof Error ? erro.message : 'Erro desconhecido no envio SMTP.'

    await prisma.emailNotification.update({
      where: { id: registro.id },
      data: {
        status: EmailNotificationStatus.FAILED,
        attempts: { increment: 1 },
        errorMessage: mensagem.slice(0, 500),
      },
    })

    console.error(`[email] Falha ao enviar notificação ${registro.id}:`, mensagem)
    return false
  }
}

/**
 * Chamada automaticamente logo após a confirmação de pagamento (Pix Automático ou Manual):
 * 1) Envia imediatamente o e-mail de confirmação da compra da cota;
 * 2) Agenda automaticamente o aviso por e-mail para a data prevista do sorteio (drawDate).
 */
export async function enviarNotificacoesConfirmacaoCompra(
  orderId: string
): Promise<void> {
  const pedido = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      raffle: {
        include: { owner: { select: { name: true } } },
      },
      confirmedTickets: {
        orderBy: { code: 'asc' },
        select: { code: true },
      },
    },
  })

  if (!pedido || pedido.status !== OrderStatus.PAID || !pedido.buyerEmail) {
    return
  }

  const codigos = pedido.confirmedTickets.map((t) => t.code)
  const listaCotas = codigos.join(', ')
  const urlRifa = `${obterBaseUrl()}/r/${pedido.raffle.slug}`
  const dataSorteioTexto = formatarDataBr(pedido.raffle.drawDate)
  const valorFormatado = formatarReal(Number(pedido.totalAmount))

  // 1. Monta e envia imediatamente o e-mail de confirmação da cota
  const assuntoConfirmacao = `Cota confirmada! ${pedido.raffle.title} (${listaCotas})`
  const htmlConfirmacao = montarLayoutEmailHtml({
    titulo: 'Sua cota está confirmada!',
    subtitulo: `Pagamento aprovado na rifa "${pedido.raffle.title}"`,
    corpoHtml: `
      <p>Olá, <strong>${pedido.buyerName}</strong>!</p>
      <p>Seu pagamento foi confirmado e sua participação está garantida definitivamente na cartela:</p>
      <div style="margin:18px 0;padding:16px;background:#f5f3ff;border:1px solid #ddd6fe;border-radius:12px;">
        <p style="margin:0 0 6px;"><strong>Rifa:</strong> ${pedido.raffle.title}</p>
        <p style="margin:0 0 6px;"><strong>Cota(s) confirmada(s):</strong> <span style="color:#6d28d9;font-weight:800;">${listaCotas}</span></p>
        <p style="margin:0 0 6px;"><strong>Valor pago:</strong> ${valorFormatado}</p>
        <p style="margin:0 0 6px;"><strong>Data prevista do sorteio:</strong> ${dataSorteioTexto}</p>
        <p style="margin:0;"><strong>Organizador:</strong> ${pedido.raffle.owner.name}</p>
      </div>
      ${
        pedido.raffle.drawDate
          ? `<p>Fique tranquilo: também <strong>agendamos um lembrete automático</strong> para o seu e-mail na data prevista do sorteio (${dataSorteioTexto}).</p>`
          : `<p>Acompanhe a evolução da cartela e o anúncio da data do sorteio diretamente pelo link abaixo.</p>`
      }
    `,
    botaoTexto: 'Acompanhar minha rifa',
    botaoUrl: urlRifa,
  })

  const notifConfirmacao = await prisma.emailNotification.upsert({
    where: {
      orderId_type: {
        orderId: pedido.id,
        type: EmailNotificationType.PURCHASE_CONFIRMED,
      },
    },
    create: {
      raffleId: pedido.raffleId,
      orderId: pedido.id,
      type: EmailNotificationType.PURCHASE_CONFIRMED,
      status: EmailNotificationStatus.PENDING,
      recipientEmail: pedido.buyerEmail,
      recipientName: pedido.buyerName,
      subject: assuntoConfirmacao,
      htmlBody: htmlConfirmacao,
      scheduledFor: new Date(),
    },
    update: {},
  })

  await despacharRegistroEmail(notifConfirmacao.id)

  // 2. Agenda aviso automático para a data prevista do sorteio (se houver drawDate)
  if (pedido.raffle.drawDate) {
    const assuntoLembrete = `Hoje é dia de sorteio! ${pedido.raffle.title}`
    const htmlLembrete = montarLayoutEmailHtml({
      titulo: 'Chegou o dia do sorteio!',
      subtitulo: `Lembrete automático da rifa "${pedido.raffle.title}"`,
      corpoHtml: `
        <p>Olá, <strong>${pedido.buyerName}</strong>!</p>
        <p>Este é o seu aviso agendado: hoje (${dataSorteioTexto}) é a data prevista para o sorteio da rifa <strong>${pedido.raffle.title}</strong>.</p>
        <div style="margin:18px 0;padding:16px;background:#fffbeb;border:1px solid #fde68a;border-radius:12px;">
          <p style="margin:0 0 6px;"><strong>Suas cotas concorrentes:</strong> <span style="color:#b45309;font-weight:800;">${listaCotas}</span></p>
          <p style="margin:0;"><strong>Organizador:</strong> ${pedido.raffle.owner.name}</p>
        </div>
        <p>Acesse a página da rifa para acompanhar o resultado oficial do sorteador animado!</p>
      `,
      botaoTexto: 'Abrir página do sorteio',
      botaoUrl: urlRifa,
    })

    await prisma.emailNotification.upsert({
      where: {
        orderId_type: {
          orderId: pedido.id,
          type: EmailNotificationType.DRAW_REMINDER,
        },
      },
      create: {
        raffleId: pedido.raffleId,
        orderId: pedido.id,
        type: EmailNotificationType.DRAW_REMINDER,
        status: EmailNotificationStatus.PENDING,
        recipientEmail: pedido.buyerEmail,
        recipientName: pedido.buyerName,
        subject: assuntoLembrete,
        htmlBody: htmlLembrete,
        scheduledFor: pedido.raffle.drawDate,
      },
      update: {
        scheduledFor: pedido.raffle.drawDate,
      },
    })
  }
}

/**
 * Processa a fila de notificações agendadas cujo prazo já chegou (scheduledFor <= agora).
 * Quando forceAllPending = true (disparo manual do organizador), envia todos os lembretes PENDING da rifa.
 */
export async function processarFilaEmailsPendentes(opcoes?: {
  raffleId?: string
  forceAllPending?: boolean
}) {
  const agora = new Date()

  const pendentes = await prisma.emailNotification.findMany({
    where: {
      status: EmailNotificationStatus.PENDING,
      ...(opcoes?.raffleId ? { raffleId: opcoes.raffleId } : {}),
      ...(opcoes?.forceAllPending ? {} : { scheduledFor: { lte: agora } }),
    },
    orderBy: { scheduledFor: 'asc' },
    take: 100,
    select: { id: true },
  })

  let enviados = 0
  let falhas = 0

  for (const item of pendentes) {
    const ok = await despacharRegistroEmail(item.id)
    if (ok) enviados += 1
    else falhas += 1
  }

  return {
    totalProcessados: pendentes.length,
    enviados,
    falhas,
  }
}

/**
 * Envia o e-mail oficial de resultado do sorteio para todos os compradores confirmados
 * (com destaque especial para o ganhador) e cancela lembretes futuros ainda pendentes.
 */
export async function enviarNotificacoesResultadoSorteio(
  raffleId: string
): Promise<{ enviados: number; falhas: number }> {
  const rifa = await prisma.raffle.findUnique({
    where: { id: raffleId },
    include: {
      drawAudit: {
        include: {
          winnerTicket: {
            include: { confirmedOrder: true },
          },
        },
      },
      orders: {
        where: {
          status: OrderStatus.PAID,
          buyerEmail: { not: null },
        },
        include: {
          confirmedTickets: { select: { code: true } },
        },
      },
    },
  })

  if (!rifa?.drawAudit) {
    return { enviados: 0, falhas: 0 }
  }

  // Cancela lembretes de data prevista que ainda não haviam sido enviados
  await prisma.emailNotification.updateMany({
    where: {
      raffleId: rifa.id,
      type: EmailNotificationType.DRAW_REMINDER,
      status: EmailNotificationStatus.PENDING,
    },
    data: { status: EmailNotificationStatus.CANCELLED },
  })

  const cotaVencedora = rifa.drawAudit.winnerTicket.code
  const pedidoVencedorId = rifa.drawAudit.winnerTicket.confirmedOrderId
  const nomeVencedor =
    rifa.drawAudit.winnerTicket.confirmedOrder?.buyerName || 'Participante'
  const urlRifa = `${obterBaseUrl()}/r/${rifa.slug}`

  let enviados = 0
  let falhas = 0

  for (const pedido of rifa.orders) {
    if (!pedido.buyerEmail) continue
    const ehGanhador = pedido.id === pedidoVencedorId

    const subject = ehGanhador
      ? `PARABÉNS! Você ganhou o sorteio de "${rifa.title}"!`
      : `Resultado do sorteio: "${rifa.title}"`

    const htmlBody = montarLayoutEmailHtml({
      titulo: ehGanhador
        ? 'Parabéns! Você foi o grande ganhador!'
        : 'O sorteio foi realizado!',
      subtitulo: `Resultado oficial da rifa "${rifa.title}"`,
      corpoHtml: ehGanhador
        ? `
          <p>Olá, <strong>${pedido.buyerName}</strong>!</p>
          <p>Sua cota <strong>${cotaVencedora}</strong> foi sorteada no sorteador oficial do RifaTudo!</p>
          <div style="margin:18px 0;padding:16px;background:#ecfdf5;border:1px solid #a7f3d0;border-radius:12px;">
            <p style="margin:0 0 6px;"><strong>Cota sorteada:</strong> ${cotaVencedora}</p>
            <p style="margin:0 0 6px;"><strong>Total de cotas participantes:</strong> ${rifa.drawAudit.eligibleCount}</p>
            <p style="margin:0;word-break:break-all;"><strong>Hash de auditoria:</strong> ${rifa.drawAudit.auditHash}</p>
          </div>
          <p>O organizador entrará em contato pelo seu WhatsApp cadastrado para a entrega do prêmio.</p>
        `
        : `
          <p>Olá, <strong>${pedido.buyerName}</strong>! Obrigado por participar de <strong>${rifa.title}</strong>.</p>
          <p>O sorteio foi concluído com transparência pelo sorteador automático da plataforma:</p>
          <div style="margin:18px 0;padding:16px;background:#f5f3ff;border:1px solid #ddd6fe;border-radius:12px;">
            <p style="margin:0 0 6px;"><strong>Cota vencedora:</strong> ${cotaVencedora}</p>
            <p style="margin:0 0 6px;"><strong>Ganhador(a):</strong> ${nomeVencedor}</p>
            <p style="margin:0;word-break:break-all;"><strong>Hash de auditoria:</strong> ${rifa.drawAudit.auditHash}</p>
          </div>
        `,
      botaoTexto: 'Ver certificado oficial do sorteio',
      botaoUrl: urlRifa,
    })

    const registro = await prisma.emailNotification.upsert({
      where: {
        orderId_type: {
          orderId: pedido.id,
          type: EmailNotificationType.DRAW_RESULT,
        },
      },
      create: {
        raffleId: rifa.id,
        orderId: pedido.id,
        type: EmailNotificationType.DRAW_RESULT,
        status: EmailNotificationStatus.PENDING,
        recipientEmail: pedido.buyerEmail,
        recipientName: pedido.buyerName,
        subject,
        htmlBody,
        scheduledFor: new Date(),
      },
      update: {},
    })

    const ok = await despacharRegistroEmail(registro.id)
    if (ok) enviados += 1
    else falhas += 1
  }

  return { enviados, falhas }
}

/**
 * Reagenda (ou cria/cancela) os lembretes DRAW_REMINDER sempre que o organizador
 * editar a data prevista do sorteio de uma rifa ainda não concluída.
 */
export async function reagendarLembretesSorteio(
  raffleId: string,
  novaDataSorteio: Date | null
): Promise<{ atualizados: number; criados: number; cancelados: number }> {
  if (!novaDataSorteio) {
    const cancelados = await prisma.emailNotification.updateMany({
      where: {
        raffleId,
        type: EmailNotificationType.DRAW_REMINDER,
        status: EmailNotificationStatus.PENDING,
      },
      data: { status: EmailNotificationStatus.CANCELLED },
    })
    return { atualizados: 0, criados: 0, cancelados: cancelados.count }
  }

  const rifa = await prisma.raffle.findUnique({
    where: { id: raffleId },
    include: {
      owner: { select: { name: true } },
      orders: {
        where: {
          status: OrderStatus.PAID,
          buyerEmail: { not: null },
        },
        include: {
          confirmedTickets: { orderBy: { code: 'asc' }, select: { code: true } },
        },
      },
    },
  })

  if (!rifa) {
    return { atualizados: 0, criados: 0, cancelados: 0 }
  }

  const dataSorteioTexto = formatarDataBr(novaDataSorteio)
  const urlRifa = `${obterBaseUrl()}/r/${rifa.slug}`

  let atualizados = 0
  let criados = 0

  for (const pedido of rifa.orders) {
    if (!pedido.buyerEmail) continue
    const listaCotas = pedido.confirmedTickets.map((t) => t.code).join(', ')

    const htmlLembrete = montarLayoutEmailHtml({
      titulo: 'Chegou o dia do sorteio!',
      subtitulo: `Lembrete automático da rifa "${rifa.title}"`,
      corpoHtml: `
        <p>Olá, <strong>${pedido.buyerName}</strong>!</p>
        <p>Este é o seu aviso agendado: hoje (${dataSorteioTexto}) é a data prevista para o sorteio da rifa <strong>${rifa.title}</strong>.</p>
        <div style="margin:18px 0;padding:16px;background:#fffbeb;border:1px solid #fde68a;border-radius:12px;">
          <p style="margin:0 0 6px;"><strong>Suas cotas concorrentes:</strong> <span style="color:#b45309;font-weight:800;">${listaCotas}</span></p>
          <p style="margin:0;"><strong>Organizador:</strong> ${rifa.owner.name}</p>
        </div>
        <p>Acesse a página da rifa para acompanhar o resultado oficial do sorteador animado!</p>
      `,
      botaoTexto: 'Abrir página do sorteio',
      botaoUrl: urlRifa,
    })

    const existente = await prisma.emailNotification.findUnique({
      where: {
        orderId_type: {
          orderId: pedido.id,
          type: EmailNotificationType.DRAW_REMINDER,
        },
      },
    })

    if (!existente) {
      await prisma.emailNotification.create({
        data: {
          raffleId: rifa.id,
          orderId: pedido.id,
          type: EmailNotificationType.DRAW_REMINDER,
          status: EmailNotificationStatus.PENDING,
          recipientEmail: pedido.buyerEmail,
          recipientName: pedido.buyerName,
          subject: `Hoje é dia de sorteio! ${rifa.title}`,
          htmlBody: htmlLembrete,
          scheduledFor: novaDataSorteio,
        },
      })
      criados += 1
    } else if (
      existente.status === EmailNotificationStatus.PENDING ||
      existente.status === EmailNotificationStatus.CANCELLED
    ) {
      await prisma.emailNotification.update({
        where: { id: existente.id },
        data: {
          status: EmailNotificationStatus.PENDING,
          subject: `Hoje é dia de sorteio! ${rifa.title}`,
          htmlBody: htmlLembrete,
          scheduledFor: novaDataSorteio,
        },
      })
      atualizados += 1
    }
  }

  return { atualizados, criados, cancelados: 0 }
}
