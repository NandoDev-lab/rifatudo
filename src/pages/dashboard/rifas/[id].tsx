import { useState } from 'react'
import type { GetServerSideProps } from 'next'
import Head from 'next/head'
import Link from 'next/link'
import { getServerSession } from 'next-auth/next'
import { authOptions } from '@/server/auth'
import { prisma } from '@/server/db'
import {
  formatarNomePublicoComprador,
  sincronizarExpiracoesRifa,
} from '@/server/services/orderService'
import type { ResultadoSorteioView } from '@/server/services/drawService'
import Navbarloged from '@/components/Navbarloged'
import AnimatedDrawModal from '@/components/AnimatedDrawModal'
import PlatformBillingModal from '@/components/PlatformBillingModal'
import style from '@/styles/raffleManage.module.css'
import drawStyle from '@/styles/draw.module.css'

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

interface NotificacaoEmailView {
  id: string
  type: string
  status: string
  recipientName: string
  recipientEmail: string
  subject: string
  scheduledFor: string
  sentAt: string | null
}

interface GestaoRifaProps {
  nomeUsuario: string
  raffle: {
    id: string
    slug: string
    title: string
    status: string
    boardType: string
    totalTickets: number
    ticketPrice: number
  }
  counts: {
    available: number
    reserved: number
    paid: number
  }
  pedidosIniciais: PedidoGestaoView[]
  notificacoesIniciais: NotificacaoEmailView[]
  sorteioInicial: ResultadoSorteioView | null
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

function rotuloTipoEmail(tipo: string): string {
  switch (tipo) {
    case 'PURCHASE_CONFIRMED':
      return 'Confirmação imediata'
    case 'DRAW_REMINDER':
      return 'Lembrete do sorteio'
    case 'DRAW_RESULT':
      return 'Resultado do sorteio'
    default:
      return tipo
  }
}

function rotuloStatusEmail(status: string): string {
  switch (status) {
    case 'SENT':
      return 'Enviado'
    case 'PENDING':
      return 'Agendado'
    case 'FAILED':
      return 'Falhou'
    case 'CANCELLED':
      return 'Cancelado'
    default:
      return status
  }
}

/**
 * Painel de gestão completa de uma rifa (/dashboard/rifas/[id]).
 * Reúne aprovação de comprovantes Pix Manual, lista de compradores confirmados,
 * notificações/agendamentos por e-mail e o Sorteador Automático Animado.
 */
export default function GestaoRifaPage({
  nomeUsuario,
  raffle,
  counts: contagensIniciais,
  pedidosIniciais,
  notificacoesIniciais,
  sorteioInicial,
}: GestaoRifaProps) {
  const [pedidos, setPedidos] = useState<PedidoGestaoView[]>(pedidosIniciais)
  const [notificacoes, setNotificacoes] =
    useState<NotificacaoEmailView[]>(notificacoesIniciais)
  const [counts, setCounts] = useState(contagensIniciais)
  const [totalTickets, setTotalTickets] = useState(raffle.totalTickets)
  const [statusRifa, setStatusRifa] = useState(raffle.status)
  const [sorteio, setSorteio] = useState<ResultadoSorteioView | null>(
    sorteioInicial
  )
  const [abrirModalSorteio, setAbrirModalSorteio] = useState(false)
  const [executandoSorteio, setExecutandoSorteio] = useState(false)
  const [confirmandoSorteio, setConfirmandoSorteio] = useState(false)
  const [expandindoCotas, setExpandindoCotas] = useState(false)
  const [modalExpansao, setModalExpansao] = useState<{
    aberto: boolean
    extraTickets: number
    amount: number
  }>({ aberto: false, extraTickets: 10, amount: 5 })
  const [ocupadoId, setOcupadoId] = useState<string | null>(null)
  const [disparandoEmails, setDisparandoEmails] = useState(false)
  const [mensagemSucesso, setMensagemSucesso] = useState('')
  const [erro, setErro] = useState('')

  const aguardando = pedidos.filter((p) => p.status === 'AWAITING_APPROVAL')
  const confirmados = pedidos.filter((p) => p.status === 'PAID')
  const outros = pedidos.filter(
    (p) => p.status !== 'AWAITING_APPROVAL' && p.status !== 'PAID'
  )
  const agendadosPendentes = notificacoes.filter((n) => n.status === 'PENDING')
  const receitaConfirmada = Number((counts.paid * raffle.ticketPrice).toFixed(2))

  // Aprova ou recusa um comprovante manual e atualiza a tela
  const handleDecisao = async (
    pedido: PedidoGestaoView,
    acao: 'approve' | 'reject'
  ) => {
    setErro('')
    setMensagemSucesso('')
    setOcupadoId(pedido.id)

    try {
      const resposta = await fetch(
        `/api/raffles/${raffle.id}/orders/${pedido.id}/${acao}`,
        { method: 'POST' }
      )
      const dados = (await resposta.json()) as {
        message?: string
        error?: string
      }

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

        setMensagemSucesso(
          'Pagamento aprovado! E-mail de confirmação enviado e lembrete do sorteio agendado.'
        )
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

  // Dispara os lembretes agendados pendentes desta rifa
  const handleDispararLembretes = async () => {
    setErro('')
    setMensagemSucesso('')
    setDisparandoEmails(true)
    try {
      const resposta = await fetch(
        `/api/raffles/${raffle.id}/notifications/dispatch`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ forceAllPending: true }),
        }
      )
      const dados = (await resposta.json()) as {
        message?: string
        error?: string
        enviados?: number
      }

      if (!resposta.ok) {
        setErro(dados.error || 'Não foi possível disparar os avisos.')
        return
      }

      setMensagemSucesso(dados.message || 'Fila de avisos processada.')
      if ((dados.enviados ?? 0) > 0) {
        const agoraIso = new Date().toISOString()
        setNotificacoes((lista) =>
          lista.map((item) =>
            item.status === 'PENDING'
              ? { ...item, status: 'SENT', sentAt: agoraIso }
              : item
          )
        )
      }
    } catch {
      setErro('Erro de conexão ao disparar lembretes por e-mail.')
    } finally {
      setDisparandoEmails(false)
    }
  }

  // Aciona expansão de +10 cotas (instantânea no Pro ou via checkout R$ 5,00 no plano gratuito)
  const handleAdicionarDezCotas = async () => {
    setErro('')
    setMensagemSucesso('')
    setExpandindoCotas(true)

    try {
      const resposta = await fetch(`/api/raffles/${raffle.id}/expand`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ extraTickets: 10 }),
      })

      const dados = (await resposta.json()) as {
        message?: string
        error?: string
        requiresPayment?: boolean
        extraTickets?: number
        amount?: number
        totalTickets?: number
      }

      if (resposta.status === 402 && dados.requiresPayment) {
        setModalExpansao({
          aberto: true,
          extraTickets: dados.extraTickets ?? 10,
          amount: dados.amount ?? 5,
        })
        return
      }

      if (!resposta.ok) {
        setErro(dados.error || 'Não foi possível adicionar novas cotas.')
        return
      }

      setTotalTickets(dados.totalTickets ?? totalTickets + 10)
      setCounts((c) => ({ ...c, available: c.available + 10 }))
      setMensagemSucesso(
        dados.message || '+10 novos números adicionados à cartela com sucesso!'
      )
    } catch {
      setErro('Erro de conexão ao expandir cotas.')
    } finally {
      setExpandindoCotas(false)
    }
  }

  // Aciona o sorteio criptográfico oficial no servidor e inicia o modal animado
  const handleExecutarSorteio = async () => {
    setErro('')
    setMensagemSucesso('')
    setExecutandoSorteio(true)
    try {
      const resposta = await fetch(`/api/raffles/${raffle.id}/draw`, {
        method: 'POST',
      })
      const dados = (await resposta.json()) as {
        draw?: ResultadoSorteioView
        error?: string
      }

      if (!resposta.ok || !dados.draw) {
        setErro(dados.error || 'Não foi possível executar o sorteio.')
        return
      }

      setSorteio(dados.draw)
      setStatusRifa('COMPLETED')
      setConfirmandoSorteio(false)
      setAbrirModalSorteio(true)
      setMensagemSucesso(
        `Sorteio concluído! Cota vencedora: ${dados.draw.winnerCode} (${dados.draw.winnerFullName || dados.draw.winnerDisplayName}). E-mails de resultado enviados.`
      )
    } catch {
      setErro('Erro de conexão ao executar o sorteio.')
    } finally {
      setExecutandoSorteio(false)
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
                Aprove comprovantes Pix, acompanhe notificações por e-mail e acione o sorteador automático animado.
              </p>
            </div>

            <div className={style.headerActions}>
              {raffle.boardType === 'NUMBERS' &&
                statusRifa !== 'COMPLETED' &&
                totalTickets < 100 && (
                  <button
                    type="button"
                    className={style.dispatchBtn}
                    disabled={expandindoCotas}
                    onClick={handleAdicionarDezCotas}
                  >
                    {expandindoCotas
                      ? 'Adicionando...'
                      : `+ Adicionar 10 cotas (${totalTickets}/100)`}
                  </button>
                )}
              {statusRifa !== 'COMPLETED' && (
                <Link
                  href={`/dashboard/rifas/${raffle.id}/editar`}
                  className={style.dispatchBtn}
                >
                  Editar rifa
                </Link>
              )}
              <Link href={`/r/${raffle.slug}`} className={style.linkBtn}>
                Abrir página da rifa →
              </Link>
            </div>
          </div>

          {/* Cartão do Sorteador Automático Animado */}
          <section className={drawStyle.drawHeroCard}>
            <div className={drawStyle.drawHeroInfo}>
              <span className={drawStyle.eyebrow}>
                {sorteio ? 'Sorteio Encerrado' : 'Sorteador Automático Animado'}
              </span>
              {sorteio ? (
                <>
                  <h2>
                    Ganhador: Cota {sorteio.winnerCode} —{' '}
                    {sorteio.winnerFullName || sorteio.winnerDisplayName}
                  </h2>
                  <p>
                    {sorteio.winnerPhone ? `WhatsApp: ${sorteio.winnerPhone} • ` : ''}
                    {sorteio.eligibleCount} cota(s) paga(s) concorreram.
                  </p>
                  <p className={drawStyle.drawHeroAudit}>
                    Auditoria SHA-256: <code>{sorteio.auditHash}</code>
                  </p>
                </>
              ) : (
                <>
                  <h2>Pronto para sortear com transparência?</h2>
                  <p>
                    O sorteio é feito criptograficamente no servidor entre as{' '}
                    <strong>{counts.paid} cota(s) paga(s)</strong>, grava auditoria SHA-256 e notifica todos por e-mail.
                  </p>
                </>
              )}
            </div>

            {sorteio ? (
              <button
                type="button"
                className={drawStyle.drawTriggerBtn}
                onClick={() => setAbrirModalSorteio(true)}
              >
                Rever animação do sorteio
              </button>
            ) : !confirmandoSorteio ? (
              <button
                type="button"
                className={drawStyle.drawTriggerBtn}
                disabled={counts.paid === 0 || statusRifa !== 'ACTIVE'}
                onClick={() => setConfirmandoSorteio(true)}
              >
                {counts.paid === 0
                  ? 'Aguardando cotas pagas'
                  : 'Realizar Sorteio Animado'}
              </button>
            ) : (
              <div className={style.headerActions}>
                <button
                  type="button"
                  className={drawStyle.secondaryBtn}
                  disabled={executandoSorteio}
                  onClick={() => setConfirmandoSorteio(false)}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  className={drawStyle.drawTriggerBtn}
                  disabled={executandoSorteio}
                  onClick={handleExecutarSorteio}
                >
                  {executandoSorteio ? 'Sorteando...' : 'Confirmar Sorteio Oficial!'}
                </button>
              </div>
            )}
          </section>

          {/* Métricas em tempo real */}
          <section className={style.metricsGrid}>
            <div className={style.metricCard}>
              <span>Cotas pagas</span>
              <strong>
                {counts.paid}/{totalTickets}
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

          {mensagemSucesso && (
            <p className={style.successAlert} role="status">
              {mensagemSucesso}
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
                          <div className={style.buyerInfo}>
                            {pedido.buyerPhone}
                            {pedido.buyerEmail ? ` • ${pedido.buyerEmail}` : ''}
                          </div>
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
                      <th>Contato</th>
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
                        <td>
                          {pedido.buyerPhone}
                          {pedido.buyerEmail ? ` (${pedido.buyerEmail})` : ''}
                        </td>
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

          {/* Seção 3: Comunicação por E-mail */}
          <section className={style.sectionCard}>
            <div className={style.sectionHeader}>
              <h2>Notificações e Agendamentos por E-mail</h2>
              <div className={style.headerActions}>
                <span className={style.countBadge}>
                  {notificacoes.length} registro(s)
                </span>
                {agendadosPendentes.length > 0 && (
                  <button
                    type="button"
                    className={style.dispatchBtn}
                    disabled={disparandoEmails}
                    onClick={handleDispararLembretes}
                  >
                    {disparandoEmails
                      ? 'Enviando...'
                      : `Disparar ${agendadosPendentes.length} lembrete(s) agora`}
                  </button>
                )}
              </div>
            </div>

            {notificacoes.length === 0 ? (
              <p className={style.emptyText}>
                Assim que uma cota for confirmada, o e-mail imediato e o lembrete para a data do sorteio aparecerão aqui.
              </p>
            ) : (
              <div className={style.tableWrap}>
                <table className={style.table}>
                  <thead>
                    <tr>
                      <th>Tipo</th>
                      <th>Destinatário</th>
                      <th>Agendado para</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {notificacoes.map((item) => (
                      <tr key={item.id}>
                        <td>
                          <strong>{rotuloTipoEmail(item.type)}</strong>
                        </td>
                        <td>
                          {item.recipientName} ({item.recipientEmail})
                        </td>
                        <td>
                          {new Date(item.scheduledFor).toLocaleDateString('pt-BR', {
                            timeZone: 'UTC',
                          })}
                        </td>
                        <td>
                          <span
                            className={`${style.statusPill} ${
                              item.status === 'SENT'
                                ? style.statusPaid
                                : item.status === 'PENDING'
                                ? style.statusPending
                                : style.statusMuted
                            }`}
                          >
                            {rotuloStatusEmail(item.status)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Seção 4: Pré-compras ativas e histórico */}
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

        {/* Modal do Sorteador Automático Animado */}
        {abrirModalSorteio && sorteio && (
          <AnimatedDrawModal
            draw={sorteio}
            showFullWinnerContact
            onClose={() => setAbrirModalSorteio(false)}
          />
        )}

        {/* Modal de Checkout para Expansão de +10 cotas (ou upgrade para Plano Pro) */}
        {modalExpansao.aberto && (
          <PlatformBillingModal
            mode="EXPAND"
            raffleId={raffle.id}
            raffleTitle={raffle.title}
            totalTickets={totalTickets}
            extraTickets={modalExpansao.extraTickets}
            singleChargeAmount={modalExpansao.amount}
            onClose={() =>
              setModalExpansao({ aberto: false, extraTickets: 10, amount: 5 })
            }
            onPaymentConfirmed={(resultado) => {
              const adicionadas = modalExpansao.extraTickets
              setTotalTickets(
                resultado.newTotalTickets ?? totalTickets + adicionadas
              )
              setCounts((c) => ({ ...c, available: c.available + adicionadas }))
              setModalExpansao({ aberto: false, extraTickets: 10, amount: 5 })
              setMensagemSucesso(
                resultado.chargeType === 'PRO_PLAN'
                  ? `Plano Pro ativado e +${adicionadas} cotas adicionadas à sua cartela!`
                  : `Expansão efetivada! +${adicionadas} novos números já estão disponíveis na cartela.`
              )
            }}
          />
        )}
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
    include: {
      drawAudit: {
        include: {
          winnerTicket: {
            include: { confirmedOrder: true },
          },
        },
      },
    },
  })

  if (!rifa || rifa.ownerId !== session.user.id) {
    return { notFound: true }
  }

  await sincronizarExpiracoesRifa(rifa.id)

  const [agrupamento, pedidos, notificacoes, cotasPagas] = await Promise.all([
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
    prisma.emailNotification.findMany({
      where: { raffleId: rifa.id },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.ticket.findMany({
      where: { raffleId: rifa.id, status: 'PAID' },
      orderBy: { code: 'asc' },
      include: { confirmedOrder: { select: { buyerName: true } } },
    }),
  ])

  const counts = { available: 0, reserved: 0, paid: 0 }
  for (const item of agrupamento) {
    if (item.status === 'AVAILABLE') counts.available = item._count._all
    if (item.status === 'RESERVED') counts.reserved = item._count._all
    if (item.status === 'PAID') counts.paid = item._count._all
  }

  let sorteioInicial: ResultadoSorteioView | null = null
  if (rifa.drawAudit) {
    const nomeCompleto =
      rifa.drawAudit.winnerTicket.confirmedOrder?.buyerName || 'Participante'
    sorteioInicial = {
      raffleId: rifa.id,
      raffleTitle: rifa.title,
      winnerCode: rifa.drawAudit.winnerTicket.code,
      winnerDisplayName: formatarNomePublicoComprador(nomeCompleto),
      winnerFullName: nomeCompleto,
      winnerPhone: rifa.drawAudit.winnerTicket.confirmedOrder?.buyerPhone ?? null,
      eligibleCount: rifa.drawAudit.eligibleCount,
      auditHash: rifa.drawAudit.auditHash,
      drawnAt: rifa.drawAudit.drawnAt.toISOString(),
      participants: cotasPagas.map((c) => ({
        ticketId: c.id,
        code: c.code,
        buyerDisplayName: formatarNomePublicoComprador(
          c.confirmedOrder?.buyerName || 'Participante'
        ),
      })),
    }
  }

  return {
    props: {
      nomeUsuario: session.user.name || session.user.email || 'Organizador',
      raffle: {
        id: rifa.id,
        slug: rifa.slug,
        title: rifa.title,
        status: rifa.status,
        boardType: rifa.boardType,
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
      notificacoesIniciais: notificacoes.map((n) => ({
        id: n.id,
        type: n.type,
        status: n.status,
        recipientName: n.recipientName,
        recipientEmail: n.recipientEmail,
        subject: n.subject,
        scheduledFor: n.scheduledFor.toISOString(),
        sentAt: n.sentAt ? n.sentAt.toISOString() : null,
      })),
      sorteioInicial,
    },
  }
}
