import { useCallback, useEffect, useState } from 'react'
import type { GetServerSideProps } from 'next'
import Head from 'next/head'
import { getServerSession } from 'next-auth/next'
import { prisma } from '@/server/db'
import { authOptions } from '@/server/auth'
import {
  obterCartelaPublica,
  type CotaPublicaView,
} from '@/server/services/orderService'
import { TEMAS_DISPONIVEIS } from '@/components/theme'
import Navbar from '@/components/navbar'
import PrePurchaseModal from '@/components/PrePurchaseModal'
import style from '@/styles/rafflePublic.module.css'

type FiltroStatus = 'ALL' | 'AVAILABLE' | 'RESERVED' | 'PAID'

interface RafflePublicProps {
  isOwnerPreview: boolean
  raffle: {
    id: string
    slug: string
    title: string
    description: string | null
    themeKey: string
    boardType: 'NUMBERS' | 'NAMES'
    prizeType: 'CASH' | 'OBJECT'
    prizeTitle: string | null
    prizeCashValue: number | null
    prizeImageUrl: string | null
    ticketPrice: number
    totalTickets: number
    visibility: 'PUBLIC' | 'UNLISTED'
    paymentMode: 'MANUAL' | 'AUTO' | 'BOTH'
    rules: string[]
    drawDate: string | null
    status: string
    ownerName: string
  }
  initialTickets: CotaPublicaView[]
}

function formatarReal(valor: number): string {
  return valor.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  })
}

/**
 * Página da rifa (/r/[slug]) com cartela interativa conectada ao PostgreSQL.
 * Permite que qualquer usuário (cadastrado ou visitante) clique em cotas livres
 * ou em pré-compra para abrir o modal de pré-compra com validade de 5 minutos.
 */
export default function RafflePublicPage({
  isOwnerPreview,
  raffle,
  initialTickets,
}: RafflePublicProps) {
  const [tickets, setTickets] = useState<CotaPublicaView[]>(initialTickets)
  const [filtroStatus, setFiltroStatus] = useState<FiltroStatus>('ALL')
  const [buscaCota, setBuscaCota] = useState('')
  const [cotaSelecionada, setCotaSelecionada] = useState<CotaPublicaView | null>(
    null
  )
  const [atualizando, setAtualizando] = useState(false)

  const imagemTema =
    TEMAS_DISPONIVEIS.find((t) => t.id === raffle.themeKey)?.imagem ||
    '/images/azulDegrade.jpg'

  // Recarrega o estado da cartela no servidor sem cache (expirando pré-compras > 5 minutos)
  const atualizarCartela = useCallback(async () => {
    if (raffle.status === 'DRAFT') return
    setAtualizando(true)
    try {
      const resposta = await fetch(
        `/api/public/raffles/${encodeURIComponent(raffle.slug)}/board?t=${Date.now()}`,
        { cache: 'no-store' }
      )
      const dados = (await resposta.json()) as { tickets?: CotaPublicaView[] }
      if (resposta.ok && dados.tickets) {
        setTickets(dados.tickets)
      }
    } finally {
      setAtualizando(false)
    }
  }, [raffle.slug, raffle.status])

  // Atualiza a cartela periodicamente e imediatamente ao retornar para a aba do navegador
  useEffect(() => {
    if (raffle.status !== 'ACTIVE') return

    const intervalo = setInterval(() => {
      void atualizarCartela()
    }, 10000)

    const aoFocarAba = () => {
      if (document.visibilityState === 'visible') {
        void atualizarCartela()
      }
    }

    document.addEventListener('visibilitychange', aoFocarAba)
    window.addEventListener('focus', aoFocarAba)

    return () => {
      clearInterval(intervalo)
      document.removeEventListener('visibilitychange', aoFocarAba)
      window.removeEventListener('focus', aoFocarAba)
    }
  }, [atualizarCartela, raffle.status])

  // Agenda atualização exata para o instante em que a próxima pré-compra de 5 minutos vencer
  useEffect(() => {
    if (raffle.status !== 'ACTIVE') return

    const prazosAtivos = tickets
      .filter((t) => t.status === 'RESERVED' && t.reservedUntil)
      .map((t) => new Date(t.reservedUntil as string).getTime())
      .filter((ms) => Number.isFinite(ms))

    if (prazosAtivos.length === 0) return

    const proximoVencimento = Math.min(...prazosAtivos)
    // Adiciona folga de 800ms para garantir que o relógio do servidor já ultrapassou expiresAt
    const atrasoMs = Math.max(800, proximoVencimento - Date.now() + 800)

    const timer = setTimeout(() => {
      void atualizarCartela()
    }, atrasoMs)

    return () => clearTimeout(timer)
  }, [tickets, atualizarCartela, raffle.status])

  const livres = tickets.filter((t) => t.status === 'AVAILABLE').length
  const preCompra = tickets.filter((t) => t.status === 'RESERVED').length
  const pagas = tickets.filter((t) => t.status === 'PAID').length

  const cotasFiltradas = tickets.filter((ticket) => {
    if (filtroStatus !== 'ALL' && ticket.status !== filtroStatus) return false
    if (
      buscaCota.trim() &&
      !ticket.code.toLowerCase().includes(buscaCota.trim().toLowerCase())
    ) {
      return false
    }
    return true
  })

  const dataFormatada = raffle.drawDate
    ? new Date(raffle.drawDate).toLocaleDateString('pt-BR', { timeZone: 'UTC' })
    : 'A definir'

  // Abre o modal de pré-compra para qualquer cota disponível ou já em pré-compra
  const handleCliqueCota = (ticket: CotaPublicaView) => {
    if (raffle.status !== 'ACTIVE' || ticket.status === 'PAID') return
    setCotaSelecionada(ticket)
  }

  return (
    <>
      <Head>
        <title>{raffle.title} — RifaTudo</title>
      </Head>

      <div className={style.page}>
        <Navbar />

        {isOwnerPreview && (
          <div className={style.draftBanner}>
            Prévia de Rascunho — publique a rifa no seu painel para liberar a pré-compra aos participantes.
          </div>
        )}

        {/* Banner com o tema de fundo escolhido */}
        <section
          className={style.hero}
          style={{ backgroundImage: `url(${imagemTema})` }}
        >
          <div className={style.heroInner}>
            <div>
              <div className={style.badges}>
                <span className={style.badge}>
                  {raffle.boardType === 'NUMBERS'
                    ? 'Cartela de Números'
                    : 'Cartela de Nomes'}
                </span>
                <span className={style.badge}>
                  {raffle.visibility === 'PUBLIC' ? 'Rifa Pública' : 'Link Privado'}
                </span>
                <span className={style.badge}>Sorteio: {dataFormatada}</span>
              </div>

              <h1 className={style.heroTitle}>{raffle.title}</h1>

              {raffle.description && (
                <p className={style.heroDesc}>{raffle.description}</p>
              )}

              <p className={style.organizer}>
                Organizado por {raffle.ownerName} •{' '}
                {raffle.paymentMode === 'BOTH'
                  ? 'Aceita Pix Automático e Pix Manual'
                  : raffle.paymentMode === 'AUTO'
                  ? 'Pagamento via Pix Automático'
                  : 'Pagamento via Pix Manual'}
              </p>
            </div>

            {/* Destaque do prêmio */}
            <aside className={style.prizeCard}>
              <span className={style.prizeLabel}>Prêmio Oficial</span>

              {raffle.prizeType === 'CASH' && raffle.prizeCashValue != null ? (
                <strong className={style.prizeValue}>
                  {formatarReal(raffle.prizeCashValue)}
                </strong>
              ) : (
                <>
                  <strong className={style.prizeValue}>
                    {raffle.prizeTitle || 'Prêmio Especial'}
                  </strong>
                  {raffle.prizeImageUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={raffle.prizeImageUrl}
                      alt={raffle.prizeTitle || 'Foto do prêmio'}
                      className={style.prizeImage}
                    />
                  )}
                </>
              )}

              <div className={style.priceStrip}>
                <span>Valor de cada cota</span>
                <strong>{formatarReal(raffle.ticketPrice)}</strong>
              </div>
            </aside>
          </div>
        </section>

        {/* Conteúdo: regras + cartela interativa */}
        <main className={style.container}>
          {raffle.rules.length > 0 && (
            <section className={style.card}>
              <h2>Regras do Sorteio</h2>
              <ul className={style.rulesList}>
                {raffle.rules.map((regra, idx) => (
                  <li key={idx}>{regra}</li>
                ))}
              </ul>
            </section>
          )}

          <section className={style.card}>
            <div className={style.boardHeader}>
              <h2>Escolha seu {raffle.boardType === 'NUMBERS' ? 'número' : 'nome'}</h2>

              <div className={style.legend}>
                <span className={style.legendItem}>
                  <i className={`${style.dot} ${style.dotAvailable}`} />
                  Disponíveis ({livres})
                </span>
                <span className={style.legendItem}>
                  <i className={`${style.dot} ${style.dotReserved}`} />
                  Pré-compra ({preCompra})
                </span>
                <span className={style.legendItem}>
                  <i className={`${style.dot} ${style.dotPaid}`} />
                  Pagas ({pagas})
                </span>

                {raffle.status === 'ACTIVE' && (
                  <button
                    type="button"
                    className={style.refreshBtn}
                    onClick={() => void atualizarCartela()}
                    disabled={atualizando}
                  >
                    {atualizando ? 'Atualizando...' : 'Atualizar'}
                  </button>
                )}
              </div>
            </div>

            {/* Filtros de status e busca rápida na cartela */}
            <div className={style.boardTools}>
              <div className={style.filterTabs}>
                {(
                  [
                    ['ALL', `Todas (${tickets.length})`],
                    ['AVAILABLE', `Disponíveis (${livres})`],
                    ['RESERVED', `Pré-compra (${preCompra})`],
                    ['PAID', `Pagas (${pagas})`],
                  ] as Array<[FiltroStatus, string]>
                ).map(([chave, rotulo]) => (
                  <button
                    key={chave}
                    type="button"
                    className={`${style.filterTab} ${
                      filtroStatus === chave ? style.filterTabActive : ''
                    }`}
                    onClick={() => setFiltroStatus(chave)}
                  >
                    {rotulo}
                  </button>
                ))}
              </div>

              <input
                type="search"
                className={style.searchInput}
                value={buscaCota}
                onChange={(e) => setBuscaCota(e.target.value)}
                placeholder={
                  raffle.boardType === 'NUMBERS'
                    ? 'Buscar número...'
                    : 'Buscar nome...'
                }
              />
            </div>

            {/* Grade interativa de cotas */}
            <div
              className={
                raffle.boardType === 'NUMBERS'
                  ? style.ticketsGridNumbers
                  : style.ticketsGridNames
              }
            >
              {cotasFiltradas.map((ticket) => {
                const classeStatus =
                  ticket.status === 'PAID'
                    ? style.ticketPaid
                    : ticket.status === 'RESERVED'
                    ? style.ticketReserved
                    : style.ticketAvailable

                const desabilitada =
                  raffle.status !== 'ACTIVE' || ticket.status === 'PAID'

                return (
                  <button
                    key={ticket.id}
                    type="button"
                    disabled={desabilitada}
                    onClick={() => handleCliqueCota(ticket)}
                    className={`${style.ticket} ${classeStatus}`}
                    title={
                      ticket.status === 'PAID'
                        ? `Confirmado por ${ticket.confirmedBuyerName || 'Participante'}`
                        : ticket.status === 'RESERVED'
                        ? `Em pré-compra (${ticket.prePurchaseCount} interessado(s)) — clique para participar`
                        : 'Disponível — clique para iniciar pré-compra'
                    }
                  >
                    <span>{ticket.code}</span>
                    {ticket.status === 'PAID' && ticket.confirmedBuyerName && (
                      <span className={style.ticketSub}>{ticket.confirmedBuyerName}</span>
                    )}
                    {ticket.status === 'RESERVED' && (
                      <span className={style.ticketSub}>
                        Pré-compra ({ticket.prePurchaseCount})
                      </span>
                    )}
                  </button>
                )
              })}
            </div>

            <p className={style.phaseHint}>
              Como funciona: clique em qualquer cota <strong>Disponível</strong> ou em{' '}
              <strong>Pré-compra</strong> para preencher seus dados. A pré-compra dura{' '}
              <strong>5 minutos</strong> e quem concluir o pagamento primeiro garante a cota
              definitivamente!
            </p>
          </section>
        </main>

        {/* Modal de Pré-compra */}
        {cotaSelecionada && (
          <PrePurchaseModal
            raffleSlug={raffle.slug}
            raffleTitle={raffle.title}
            ticketPrice={raffle.ticketPrice}
            selectedTicket={cotaSelecionada}
            onClose={() => {
              setCotaSelecionada(null)
              void atualizarCartela()
            }}
            onBoardUpdated={atualizarCartela}
          />
        )}
      </div>
    </>
  )
}

export const getServerSideProps: GetServerSideProps<RafflePublicProps> = async (
  context
) => {
  const slug = Array.isArray(context.params?.slug)
    ? context.params?.slug[0]
    : context.params?.slug

  if (!slug) {
    return { notFound: true }
  }

  const rifa = await prisma.raffle.findUnique({
    where: { slug },
    include: {
      owner: { select: { id: true, name: true } },
    },
  })

  if (!rifa) {
    return { notFound: true }
  }

  // Rascunhos só podem ser visualizados pelo próprio dono autenticado
  let isOwnerPreview = false
  if (rifa.status === 'DRAFT') {
    const session = await getServerSession(context.req, context.res, authOptions)
    if (session?.user?.id !== rifa.ownerId) {
      return { notFound: true }
    }
    isOwnerPreview = true
  }

  const cotas = await obterCartelaPublica(rifa.id)

  const regras = Array.isArray(rifa.rules)
    ? rifa.rules.filter((item): item is string => typeof item === 'string')
    : []

  return {
    props: {
      isOwnerPreview,
      raffle: {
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
        visibility: rifa.visibility,
        paymentMode: rifa.paymentMode,
        rules: regras,
        drawDate: rifa.drawDate ? rifa.drawDate.toISOString() : null,
        status: rifa.status,
        ownerName: rifa.owner.name,
      },
      initialTickets: cotas,
    },
  }
}
