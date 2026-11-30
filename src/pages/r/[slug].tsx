import type { GetServerSideProps } from 'next'
import Head from 'next/head'
import { getServerSession } from 'next-auth/next'
import { prisma } from '@/server/db'
import { authOptions } from '@/server/auth'
import { TEMAS_DISPONIVEIS } from '@/components/theme'
import Navbar from '@/components/navbar'
import style from '@/styles/rafflePublic.module.css'

interface TicketView {
  id: string
  code: string
  status: 'AVAILABLE' | 'RESERVED' | 'PAID'
}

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
  tickets: TicketView[]
}

function formatarReal(valor: number): string {
  return valor.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  })
}

/**
 * Página da rifa (/r/[slug]) carregada diretamente do PostgreSQL.
 * Exibe tema personalizado, prêmio, regras e a cartela real de números ou nomes.
 * A seleção/reserva interativa e o pagamento Pix serão adicionados nas Fases 3 e 4.
 */
export default function RafflePublicPage({
  isOwnerPreview,
  raffle,
  tickets,
}: RafflePublicProps) {
  const imagemTema =
    TEMAS_DISPONIVEIS.find((t) => t.id === raffle.themeKey)?.imagem ||
    '/images/azulDegrade.jpg'

  const livres = tickets.filter((t) => t.status === 'AVAILABLE').length
  const reservadas = tickets.filter((t) => t.status === 'RESERVED').length
  const pagas = tickets.filter((t) => t.status === 'PAID').length

  const dataFormatada = raffle.drawDate
    ? new Date(raffle.drawDate).toLocaleDateString('pt-BR', { timeZone: 'UTC' })
    : 'A definir'

  return (
    <>
      <Head>
        <title>{raffle.title} — RifaTudo</title>
      </Head>

      <div className={style.page}>
        <Navbar />

        {isOwnerPreview && (
          <div className={style.draftBanner}>
            Prévia de Rascunho — apenas você (organizador) consegue visualizar esta página até publicá-la no painel.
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

        {/* Conteúdo: regras + cartela real do banco */}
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
              <h2>Cartela ({raffle.totalTickets} cotas)</h2>

              <div className={style.legend}>
                <span className={style.legendItem}>
                  <i className={`${style.dot} ${style.dotAvailable}`} />
                  Disponíveis ({livres})
                </span>
                <span className={style.legendItem}>
                  <i className={`${style.dot} ${style.dotReserved}`} />
                  Reservadas ({reservadas})
                </span>
                <span className={style.legendItem}>
                  <i className={`${style.dot} ${style.dotPaid}`} />
                  Pagas ({pagas})
                </span>
              </div>
            </div>

            <div
              className={
                raffle.boardType === 'NUMBERS'
                  ? style.ticketsGridNumbers
                  : style.ticketsGridNames
              }
            >
              {tickets.map((ticket) => {
                const classeStatus =
                  ticket.status === 'PAID'
                    ? style.ticketPaid
                    : ticket.status === 'RESERVED'
                    ? style.ticketReserved
                    : style.ticketAvailable

                return (
                  <div
                    key={ticket.id}
                    className={`${style.ticket} ${classeStatus}`}
                  >
                    {ticket.code}
                  </div>
                )
              })}
            </div>

            <p className={style.phaseHint}>
              Cartela carregada diretamente do PostgreSQL. A reserva interativa de cotas, vitrine pública (/rifas) e checkout Pix serão habilitados nas Fases 3 e 4.
            </p>
          </section>
        </main>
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
      tickets: {
        orderBy: { code: 'asc' },
        select: { id: true, code: true, status: true },
      },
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
      tickets: rifa.tickets,
    },
  }
}
