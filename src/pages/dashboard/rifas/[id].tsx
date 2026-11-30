import { useState } from 'react'
import type { GetServerSideProps } from 'next'
import Head from 'next/head'
import Link from 'next/link'
import { getServerSession } from 'next-auth/next'
import { authOptions } from '@/server/auth'
import { prisma } from '@/server/db'
import { sincronizarExpiracoesRifa } from '@/server/services/orderService'
import Navbarloged from '@/components/Navbarloged'
import style from '@/styles/raffleManage.module.css'

interface PedidoGestaoView {
  id: string
  buyerName: string
  buyerPhone: string
  buyerEmail: string | null
  totalAmount: number
  status: string
  createdAt: string
  codes: string[]
  paymentMethod: string | null
  receiptUrl: string | null
  confirmedAt: string | null
}

interface GestaoRifaProps {
  nomeUsuario: string
  raffle: {
    id: string
    slug: string
    title: string
    status: string
    totalTickets: number
    ticketPrice: number
  }
  counts: {
    available: number
    reserved: number
    paid: number
  }
  pedidosIniciais: PedidoGestaoView[]
}

function formatarReal(valor: number): string {
  return valor.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  })
}

function rotuloStatusPedido(status: string): string {
  switch (status) {
    case 'PAID':
      return 'Pago'
    case 'AWAITING_APPROVAL':
      return 'Aguardando aprovação'
    case 'PENDING':
      return 'Pré-compra ativa'
    case 'EXPIRED':
      return 'Expirado (5 min)'
    case 'SUPERSEDED':
      return 'Superado (outro pagou primeiro)'
    case 'REJECTED':
      return 'Recusado'
    default:
      return status
  }
}

/**
 * Painel de gestão de uma rifa específica (/dashboard/rifas/[id]).
 * Permite ao organizador conferir e aprovar/recusar comprovantes de Pix Manual
 * e acompanhar todos os compradores confirmados e pré-compras.
 */
export default function GestaoRifaPage({
  nomeUsuario,
  raffle,
  counts: contagensIniciais,
  pedidosIniciais,
}: GestaoRifaProps) {
  const [pedidos, setPedidos] = useState<PedidoGestaoView[]>(pedidosIniciais)
  const [counts, setCounts] = useState(contagensIniciais)
  const [ocupadoId, setOcupadoId] = useState<string | null>(null)
  const [erro, setErro] = useState('')

  const aguardando = pedidos.filter((p) => p.status === 'AWAITING_APPROVAL')
  const confirmados = pedidos.filter((p) => p.status === 'PAID')
  const outros = pedidos.filter(
    (p) => p.status !== 'AWAITING_APPROVAL' && p.status !== 'PAID'
  )
  const receitaConfirmada = Number((counts.paid * raffle.ticketPrice).toFixed(2))

  // Aprova ou recusa um comprovante manual e atualiza a lista local
  const handleDecisao = async (
    pedido: PedidoGestaoView,
    acao: 'approve' | 'reject'
  ) => {
    setErro('')
    setOcupadoId(pedido.id)

    try {
      const resposta = await fetch(
        `/api/raffles/${raffle.id}/orders/${pedido.id}/${acao}`,
        { method: 'POST' }
      )
      const dados = (await resposta.json()) as { error?: string }

      if (!resposta.ok) {
        setErro(dados.error || 'Não foi possível processar esta ação.')
        return
      }

      if (acao === 'approve') {
        const qtd = pedido.codes.length
        const setCodigos = new Set(pedido.codes)

        setPedidos((lista) =>
          lista.map((item) => {
            if (item.id === pedido.id) {
              return {
                ...item,
                status: 'PAID',
                confirmedAt: new Date().toISOString(),
              }
            }
            // Reflete encerramento de concorrentes que disputavam as mesmas cotas
            if (
              (item.status === 'PENDING' || item.status === 'AWAITING_APPROVAL') &&
              item.codes.some((c) => setCodigos.has(c))
            ) {
              return { ...item, status: 'SUPERSEDED' }
            }
            return item
          })
        )

        setCounts((c) => ({
          available: c.available,
          reserved: Math.max(0, c.reserved - qtd),
          paid: c.paid + qtd,
        }))
      } else {
        setPedidos((lista) =>
          lista.map((item) =>
            item.id === pedido.id ? { ...item, status: 'REJECTED' } : item
          )
        )
      }
    } catch {
      setErro('Erro de conexão ao processar o comprovante.')
    } finally {
      setOcupadoId(null)
    }
  }

  return (
    <>
      <Head>
        <title>Gerenciar: {raffle.title} — RifaTudo</title>
      </Head>

      <div className={style.page}>
        <Navbarloged nome={nomeUsuario} />

        <main className={style.container}>
          <Link href="/dashboard" className={style.backLink}>
            ← Voltar para Minhas Rifas
          </Link>

          <div className={style.header}>
            <div>
              <h1>{raffle.title}</h1>
              <p>
                Aprove comprovantes de Pix Manual, acompanhe liquidações automáticas e veja os compradores confirmados.
              </p>
            </div>

            <div className={style.headerActions}>
              <Link href={`/r/${raffle.slug}`} className={style.linkBtn}>
                Abrir página da rifa →
              </Link>
            </div>
          </div>

          {/* Métricas em tempo real */}
          <section className={style.metricsGrid}>
            <div className={style.metricCard}>
              <span>Cotas pagas</span>
              <strong>
                {counts.paid}/{raffle.totalTickets}
              </strong>
            </div>
            <div
              className={`${style.metricCard} ${
                aguardando.length > 0 ? style.metricHighlight : ''
              }`}
            >
              <span>Comprovantes pendentes</span>
              <strong>{aguardando.length}</strong>
            </div>
            <div className={style.metricCard}>
              <span>Em pré-compra</span>
              <strong>{counts.reserved}</strong>
            </div>
            <div className={style.metricCard}>
              <span>Disponíveis</span>
              <strong>{counts.available}</strong>
            </div>
            <div className={style.metricCard}>
              <span>Arrecadação confirmada</span>
              <strong>{formatarReal(receitaConfirmada)}</strong>
            </div>
          </section>

          {erro && (
            <p className={style.errorAlert} role="alert">
              {erro}
            </p>
          )}

          {/* Seção 1: Comprovantes aguardando conferência manual */}
          <section className={style.sectionCard}>
            <div className={style.sectionHeader}>
              <h2>Comprovantes aguardando aprovação (Pix Manual)</h2>
              <span className={style.countBadge}>{aguardando.length} pendente(s)</span>
            </div>

            {aguardando.length === 0 ? (
              <p className={style.emptyText}>
                Nenhum comprovante pendente de análise no momento.
              </p>
            ) : (
              <div className={style.approvalList}>
                {aguardando.map((pedido) => {
                  const ocupado = ocupadoId === pedido.id
                  return (
                    <article key={pedido.id} className={style.approvalCard}>
                      <div className={style.approvalTop}>
                        <div>
                          <div className={style.buyerName}>{pedido.buyerName}</div>
                          <div className={style.buyerInfo}>{pedido.buyerPhone}</div>
                        </div>
                        <span className={style.amountTag}>
                          {formatarReal(pedido.totalAmount)}
                        </span>
                      </div>

                      <div className={style.codesLine}>
                        Cotas: {pedido.codes.join(', ')}
                      </div>

                      {pedido.receiptUrl && (
                        <a
                          href={pedido.receiptUrl}
                          target="_blank"
                          rel="noreferrer"
                          className={style.receiptLink}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={pedido.receiptUrl}
                            alt={`Comprovante de ${pedido.buyerName}`}
                            className={style.receiptThumb}
                          />
                          <span>Abrir comprovante em nova aba ↗</span>
                        </a>
                      )}

                      <div className={style.approvalActions}>
                        <button
                          type="button"
                          className={style.approveBtn}
                          disabled={ocupado}
                          onClick={() => handleDecisao(pedido, 'approve')}
                        >
                          {ocupado ? 'Processando...' : 'Aprovar pagamento'}
                        </button>
                        <button
                          type="button"
                          className={style.rejectBtn}
                          disabled={ocupado}
                          onClick={() => handleDecisao(pedido, 'reject')}
                        >
                          Recusar
                        </button>
                      </div>
                    </article>
                  )
                })}
              </div>
            )}
          </section>

          {/* Seção 2: Participantes confirmados definitivamente */}
          <section className={style.sectionCard}>
            <div className={style.sectionHeader}>
              <h2>Participantes confirmados (elegíveis ao sorteio)</h2>
              <span className={style.countBadge}>{confirmados.length} pedido(s)</span>
            </div>

            {confirmados.length === 0 ? (
              <p className={style.emptyText}>
                Ainda não há pagamentos confirmados nesta rifa.
              </p>
            ) : (
              <div className={style.tableWrap}>
                <table className={style.table}>
                  <thead>
                    <tr>
                      <th>Comprador</th>
                      <th>WhatsApp</th>
                      <th>Cotas</th>
                      <th>Valor</th>
                      <th>Método</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {confirmados.map((pedido) => (
                      <tr key={pedido.id}>
                        <td>
                          <strong>{pedido.buyerName}</strong>
                        </td>
                        <td>{pedido.buyerPhone}</td>
                        <td>{pedido.codes.join(', ')}</td>
                        <td>{formatarReal(pedido.totalAmount)}</td>
                        <td>
                          {pedido.paymentMethod === 'AUTO_PIX'
                            ? 'Pix Automático'
                            : 'Pix Manual'}
                        </td>
                        <td>
                          <span className={`${style.statusPill} ${style.statusPaid}`}>
                            Confirmado
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Seção 3: Pré-compras ativas e histórico de tentativas */}
          {outros.length > 0 && (
            <section className={style.sectionCard}>
              <div className={style.sectionHeader}>
                <h2>Pré-compras ativas e histórico</h2>
                <span className={style.countBadge}>{outros.length} registro(s)</span>
              </div>

              <div className={style.tableWrap}>
                <table className={style.table}>
                  <thead>
                    <tr>
                      <th>Interessado</th>
                      <th>WhatsApp</th>
                      <th>Cotas</th>
                      <th>Valor</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {outros.map((pedido) => (
                      <tr key={pedido.id}>
                        <td>{pedido.buyerName}</td>
                        <td>{pedido.buyerPhone}</td>
                        <td>{pedido.codes.join(', ')}</td>
                        <td>{formatarReal(pedido.totalAmount)}</td>
                        <td>
                          <span
                            className={`${style.statusPill} ${
                              pedido.status === 'PENDING'
                                ? style.statusPending
                                : style.statusMuted
                            }`}
                          >
                            {rotuloStatusPedido(pedido.status)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </main>
      </div>
    </>
  )
}

export const getServerSideProps: GetServerSideProps<GestaoRifaProps> = async (
  context
) => {
  const session = await getServerSession(context.req, context.res, authOptions)
  if (!session?.user?.id) {
    return {
      redirect: {
        destination: '/login',
        permanent: false,
      },
    }
  }

  const raffleId = Array.isArray(context.params?.id)
    ? context.params?.id[0]
    : context.params?.id

  if (!raffleId) {
    return { notFound: true }
  }

  const rifa = await prisma.raffle.findUnique({
    where: { id: raffleId },
  })

  if (!rifa || rifa.ownerId !== session.user.id) {
    return { notFound: true }
  }

  await sincronizarExpiracoesRifa(rifa.id)

  const [agrupamento, pedidos] = await Promise.all([
    prisma.ticket.groupBy({
      by: ['status'],
      where: { raffleId: rifa.id },
      _count: { _all: true },
    }),
    prisma.order.findMany({
      where: { raffleId: rifa.id },
      orderBy: { createdAt: 'desc' },
      include: {
        payment: true,
        orderTickets: {
          include: {
            ticket: { select: { code: true } },
          },
        },
      },
    }),
  ])

  const counts = { available: 0, reserved: 0, paid: 0 }
  for (const item of agrupamento) {
    if (item.status === 'AVAILABLE') counts.available = item._count._all
    if (item.status === 'RESERVED') counts.reserved = item._count._all
    if (item.status === 'PAID') counts.paid = item._count._all
  }

  return {
    props: {
      nomeUsuario: session.user.name || session.user.email || 'Organizador',
      raffle: {
        id: rifa.id,
        slug: rifa.slug,
        title: rifa.title,
        status: rifa.status,
        totalTickets: rifa.totalTickets,
        ticketPrice: Number(rifa.ticketPrice),
      },
      counts,
      pedidosIniciais: pedidos.map((p) => ({
        id: p.id,
        buyerName: p.buyerName,
        buyerPhone: p.buyerPhone,
        buyerEmail: p.buyerEmail,
        totalAmount: Number(p.totalAmount),
        status: p.status,
        createdAt: p.createdAt.toISOString(),
        codes: p.orderTickets.map((l) => l.ticket.code),
        paymentMethod: p.payment?.method ?? null,
        receiptUrl: p.payment?.receiptUrl ?? null,
        confirmedAt: p.payment?.confirmedAt
          ? p.payment.confirmedAt.toISOString()
          : null,
      })),
    },
  }
}
