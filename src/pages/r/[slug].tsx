import { useCallback, useEffect, useState } from 'react'
import type { GetServerSideProps } from 'next'
import Head from 'next/head'
import { getServerSession } from 'next-auth/next'
import { prisma } from '@/server/db'
import { authOptions } from '@/server/auth'
import {
  formatarNomePublicoComprador,
  obterCartelaPublica,
  type CotaPublicaView,
} from '@/server/services/orderService'
import type { ResultadoSorteioView } from '@/server/services/drawService'
import { TEMAS_DISPONIVEIS } from '@/components/theme'
import Navbar from '@/components/navbar'
import PrePurchaseModal from '@/components/PrePurchaseModal'
import QueueWaitingModal, {
  type VagaFilaAutorizada,
} from '@/components/QueueWaitingModal'
import AnimatedDrawModal from '@/components/AnimatedDrawModal'
import {
  gerarFingerprintAuxiliar,
  lerSessaoFilaExistente,
} from '@/server/services/queueSession'
import { registrarVisitanteAtivo } from '@/server/services/visitorTelemetry'
import style from '@/styles/rafflePublic.module.css'
import drawStyle from '@/styles/draw.module.css'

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
  drawResult: ResultadoSorteioView | null
}

function formatarReal(valor: number): string {
  return valor.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  })
}

/**
 * Página da rifa (/r/[slug]) com cartela interativa conectada ao PostgreSQL.
 * Exibe pré-compra concorrente (5 min), checkout Pix com QR Code e, após
 * o sorteio, o Certificado Oficial de Auditoria com replay animado.
 */
export default function RafflePublicPage({
  isOwnerPreview,
  raffle,
  initialTickets,
  drawResult,
}: RafflePublicProps) {
  const [tickets, setTickets] = useState<CotaPublicaView[]>(initialTickets)
  const [filtroStatus, setFiltroStatus] = useState<FiltroStatus>('ALL')
  const [buscaCota, setBuscaCota] = useState('')
  const [codigosSelecionados, setCodigosSelecionados] = useState<string[]>([])
  const [modalAberto, setModalAberto] = useState(false)
  const [entrandoNaFila, setEntrandoNaFila] = useState(false)
  const [erroFila, setErroFila] = useState('')
  const [vagaAutorizada, setVagaAutorizada] = useState<VagaFilaAutorizada | null>(null)
  const [estadoEsperaFila, setEstadoEsperaFila] = useState<{
    entryId: string
    position: number
    totalWaiting: number
    pollIntervalMs: number
    message: string
  } | null>(null)
  const [abrirReplaySorteio, setAbrirReplaySorteio] = useState(false)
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

  // Atualiza a cartela periodicamente (com jitter para evitar picos sincronizados e pausa em aba oculta)
  useEffect(() => {
    if (raffle.status !== 'ACTIVE') return

    const intervaloMs = 15000 + Math.floor(Math.random() * 3000)
    const intervalo = setInterval(() => {
      if (document.visibilityState === 'visible') {
        void atualizarCartela()
      }
    }, intervaloMs)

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

  // Seleciona ou desmarca a cota para compra individual ou múltipla (até 50 cotas)
  const handleCliqueCota = (ticket: CotaPublicaView) => {
    if (raffle.status !== 'ACTIVE' || ticket.status === 'PAID') return
    setCodigosSelecionados((anteriores) => {
      if (anteriores.includes(ticket.code)) {
        return anteriores.filter((c) => c !== ticket.code)
      }
      if (anteriores.length >= 50) return anteriores
      return [...anteriores, ticket.code]
    })
  }

  // Solicita entrada controlada na operação de compra (fila individual + limite global)
  const solicitarVagaNaFila = useCallback(async (): Promise<VagaFilaAutorizada | null> => {
    setErroFila('')
    setEntrandoNaFila(true)

    try {
      const resposta = await fetch(
        `/api/public/raffles/${encodeURIComponent(raffle.slug)}/queue/enter`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
        }
      )

      const dados = (await resposta.json()) as {
        queue?: {
          entryId: string
          status: 'ADMITTED' | 'WAITING'
          queueToken: string | null
          expiresAt: string | null
          position: number
          totalWaiting: number
          pollIntervalMs: number
          message: string
        }
        error?: string
      }

      if (!resposta.ok || !dados.queue) {
        setErroFila(
          dados.error || 'Não foi possível verificar a disponibilidade no momento.'
        )
        return null
      }

      const q = dados.queue
      if (q.status === 'ADMITTED' && q.queueToken) {
        const vaga: VagaFilaAutorizada = {
          entryId: q.entryId,
          queueToken: q.queueToken,
          expiresAt: q.expiresAt,
        }
        setEstadoEsperaFila(null)
        setVagaAutorizada(vaga)
        setModalAberto(true)
        return vaga
      }

      // Sem vaga imediata: abre o modal amigável de fila de espera (sem bloquear navegação anterior)
      setModalAberto(false)
      setVagaAutorizada(null)
      setEstadoEsperaFila({
        entryId: q.entryId,
        position: q.position,
        totalWaiting: q.totalWaiting,
        pollIntervalMs: q.pollIntervalMs,
        message: q.message,
      })
      return null
    } catch {
      setErroFila('Erro de conexão ao verificar a fila de atendimento. Tente novamente.')
      return null
    } finally {
      setEntrandoNaFila(false)
    }
  }, [raffle.slug])

  // Objetos completos das cotas selecionadas (removendo automaticamente se alguma virou PAID)
  const cotasSelecionadas = tickets.filter(
    (t) => t.status !== 'PAID' && codigosSelecionados.includes(t.code)
  )
  const totalCarrinho = Number(
    (cotasSelecionadas.length * raffle.ticketPrice).toFixed(2)
  )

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
                <span className={style.badge}>
                  {raffle.status === 'COMPLETED'
                    ? 'Sorteio Encerrado'
                    : `Sorteio: ${dataFormatada}`}
                </span>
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

        {/* Conteúdo: resultado oficial (quando sorteada) + regras + cartela */}
        <main className={style.container}>
          {drawResult && (
            <section className={drawStyle.drawHeroCard} aria-label="Resultado oficial do sorteio">
              <div className={drawStyle.drawHeroInfo}>
                <span className={drawStyle.eyebrow}>
                  Resultado Oficial Auditado
                </span>
                <h2>
                  Cota vencedora: {drawResult.winnerCode} —{' '}
                  {drawResult.winnerDisplayName}
                </h2>
                <p>
                  Sorteio realizado em{' '}
                  {new Date(drawResult.drawnAt).toLocaleString('pt-BR')} entre{' '}
                  {drawResult.eligibleCount} cota(s) paga(s).
                </p>
                <p className={drawStyle.drawHeroAudit}>
                  Certificado SHA-256: <code>{drawResult.auditHash}</code>
                </p>
              </div>

              <button
                type="button"
                className={drawStyle.drawTriggerBtn}
                onClick={() => setAbrirReplaySorteio(true)}
              >
                Assistir revelação animada
              </button>
            </section>
          )}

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
              <h2>
                {raffle.status === 'COMPLETED'
                  ? 'Cartela Final'
                  : `Escolha seu ${raffle.boardType === 'NUMBERS' ? 'número' : 'nome'}`}
              </h2>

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
                const ehVencedora = drawResult?.winnerCode === ticket.code
                const estaSelecionada = codigosSelecionados.includes(ticket.code)
                const classeStatus = ehVencedora
                  ? style.ticketWinner
                  : ticket.status === 'PAID'
                  ? style.ticketPaid
                  : estaSelecionada
                  ? style.ticketSelected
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
                      ehVencedora
                        ? `Cota vencedora! (${ticket.confirmedBuyerName || 'Ganhador'})`
                        : ticket.status === 'PAID'
                        ? `Confirmado por ${ticket.confirmedBuyerName || 'Participante'}`
                        : estaSelecionada
                        ? 'Selecionada — clique novamente para remover'
                        : ticket.status === 'RESERVED'
                        ? `Em pré-compra (${ticket.prePurchaseCount} interessado(s)) — clique para selecionar`
                        : 'Disponível — clique para selecionar'
                    }
                  >
                    <span>{ticket.code}</span>
                    {ehVencedora && <span className={style.ticketSub}>★ Ganhador</span>}
                    {!ehVencedora && estaSelecionada && (
                      <span className={style.ticketSub}>✓ Selecionada</span>
                    )}
                    {!ehVencedora &&
                      !estaSelecionada &&
                      ticket.status === 'PAID' &&
                      ticket.confirmedBuyerName && (
                        <span className={style.ticketSub}>
                          {ticket.confirmedBuyerName}
                        </span>
                      )}
                    {!estaSelecionada && ticket.status === 'RESERVED' && (
                      <span className={style.ticketSub}>
                        Pré-compra ({ticket.prePurchaseCount})
                      </span>
                    )}
                  </button>
                )
              })}
            </div>

            {/* Barra flutuante de carrinho para finalizar 1 ou múltiplas cotas de uma vez */}
            {raffle.status === 'ACTIVE' && cotasSelecionadas.length > 0 && (
              <div className={style.cartBar}>
                <div className={style.cartInfo}>
                  <strong>
                    {cotasSelecionadas.length === 1
                      ? '1 cota selecionada'
                      : `${cotasSelecionadas.length} cotas selecionadas`}{' '}
                    • {formatarReal(totalCarrinho)}
                  </strong>
                  <span>
                    Cotas:{' '}
                    {cotasSelecionadas
                      .slice(0, 8)
                      .map((c) => c.code)
                      .join(', ')}
                    {cotasSelecionadas.length > 8
                      ? ` +${cotasSelecionadas.length - 8}`
                      : ''}
                  </span>
                </div>

                <div className={style.cartActions}>
                  <button
                    type="button"
                    className={style.cartClearBtn}
                    onClick={() => setCodigosSelecionados([])}
                  >
                    Limpar
                  </button>
                  <button
                    type="button"
                    className={style.cartCheckoutBtn}
                    disabled={entrandoNaFila}
                    onClick={() => void solicitarVagaNaFila()}
                  >
                    {entrandoNaFila ? 'Verificando vaga...' : 'Continuar pré-compra →'}
                  </button>
                </div>
              </div>
            )}

            {erroFila && (
              <p className={style.modalError} role="alert" style={{ marginTop: '0.85rem' }}>
                {erroFila}
              </p>
            )}

            {raffle.status === 'ACTIVE' && (
              <p className={style.phaseHint}>
                Como funciona: clique em uma ou várias cotas <strong>Disponíveis</strong> ou em{' '}
                <strong>Pré-compra</strong> para adicioná-las ao seu pedido e clique em{' '}
                <strong>Continuar pré-compra</strong>. A pré-compra dura <strong>5 minutos</strong> e
                quem concluir o pagamento primeiro garante as cotas definitivamente!
              </p>
            )}
          </section>
        </main>

        {/* Modal de Fila de Espera (exibido apenas quando a rifa/plataforma atinge o limite simultâneo) */}
        {estadoEsperaFila && cotasSelecionadas.length > 0 && (
          <QueueWaitingModal
            raffleSlug={raffle.slug}
            raffleTitle={raffle.title}
            entryId={estadoEsperaFila.entryId}
            initialPosition={estadoEsperaFila.position}
            initialTotalWaiting={estadoEsperaFila.totalWaiting}
            initialPollIntervalMs={estadoEsperaFila.pollIntervalMs}
            initialMessage={estadoEsperaFila.message}
            onAdmitted={(vaga) => {
              setEstadoEsperaFila(null)
              setVagaAutorizada(vaga)
              setModalAberto(true)
            }}
            onCancel={() => {
              setEstadoEsperaFila(null)
            }}
          />
        )}

        {/* Modal de Pré-compra (1 ou múltiplas cotas) */}
        {modalAberto && cotasSelecionadas.length > 0 && (
          <PrePurchaseModal
            raffleSlug={raffle.slug}
            raffleTitle={raffle.title}
            ticketPrice={raffle.ticketPrice}
            selectedTickets={cotasSelecionadas}
            queueEntryId={vagaAutorizada?.entryId ?? null}
            queueToken={vagaAutorizada?.queueToken ?? null}
            onRequestNewQueueSlot={solicitarVagaNaFila}
            onClose={() => {
              setModalAberto(false)
              setVagaAutorizada(null)
              setCodigosSelecionados([])
              void atualizarCartela()
            }}
            onBoardUpdated={atualizarCartela}
          />
        )}

        {/* Modal de Replay do Sorteador Animado */}
        {abrirReplaySorteio && drawResult && (
          <AnimatedDrawModal
            draw={drawResult}
            onClose={() => setAbrirReplaySorteio(false)}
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
      drawAudit: {
        include: {
          winnerTicket: {
            include: { confirmedOrder: { select: { buyerName: true } } },
          },
        },
      },
    },
  })

  if (!rifa) {
    return { notFound: true }
  }

  // Telemetria leve de visitante abrindo a página da rifa (navegação 100% livre, zero escrita no BD)
  const chaveVisitante =
    lerSessaoFilaExistente(context.req) ||
    `anon_${gerarFingerprintAuxiliar(context.req)}`
  registrarVisitanteAtivo(chaveVisitante)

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

  let drawResult: ResultadoSorteioView | null = null
  if (rifa.drawAudit) {
    const nomeCompleto =
      rifa.drawAudit.winnerTicket.confirmedOrder?.buyerName || 'Participante'
    drawResult = {
      raffleId: rifa.id,
      raffleTitle: rifa.title,
      winnerCode: rifa.drawAudit.winnerTicket.code,
      winnerDisplayName: formatarNomePublicoComprador(nomeCompleto),
      eligibleCount: rifa.drawAudit.eligibleCount,
      auditHash: rifa.drawAudit.auditHash,
      drawnAt: rifa.drawAudit.drawnAt.toISOString(),
      participants: cotas
        .filter((c) => c.status === 'PAID')
        .map((c) => ({
          ticketId: c.id,
          code: c.code,
          buyerDisplayName: c.confirmedBuyerName || 'Participante',
        })),
    }
  }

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
      drawResult,
    },
  }
}
