import { FormEvent, useState } from 'react'
import type { GetServerSideProps } from 'next'
import Head from 'next/head'
import Link from 'next/link'
import {
  listarRifasPublicas,
  type ResumoRifaVitrine,
} from '@/server/services/raffleService'
import { TEMAS_DISPONIVEIS } from '@/components/theme'
import Navbar from '@/components/navbar'
import style from '@/styles/vitrine.module.css'

interface VitrineProps {
  rifasIniciais: ResumoRifaVitrine[]
}

function formatarReal(valor: number): string {
  return valor.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  })
}

/**
 * Vitrine Pública da plataforma RifaTudo (/rifas).
 * Exibe somente rifas ativas com visibilidade PUBLIC definidas pelo criador,
 * com busca e filtros em tempo real por tipo de cartela e tipo de prêmio.
 */
export default function VitrineRifasPage({ rifasIniciais }: VitrineProps) {
  const [rifas, setRifas] = useState<ResumoRifaVitrine[]>(rifasIniciais)
  const [busca, setBusca] = useState('')
  const [tipoCartela, setTipoCartela] = useState('')
  const [tipoPremio, setTipoPremio] = useState('')
  const [carregando, setCarregando] = useState(false)

  // Consulta a API pública aplicando os filtros selecionados
  const aplicarFiltros = async (
    termo: string,
    board: string,
    prize: string
  ) => {
    setCarregando(true)
    try {
      const params = new URLSearchParams()
      if (termo.trim()) params.set('search', termo.trim())
      if (board) params.set('boardType', board)
      if (prize) params.set('prizeType', prize)

      const resposta = await fetch(`/api/raffles/public?${params.toString()}`)
      const dados = (await resposta.json()) as { raffles?: ResumoRifaVitrine[] }
      if (resposta.ok && dados.raffles) {
        setRifas(dados.raffles)
      }
    } finally {
      setCarregando(false)
    }
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void aplicarFiltros(busca, tipoCartela, tipoPremio)
  }

  return (
    <>
      <Head>
        <title>Vitrine de Rifas Públicas — RifaTudo</title>
        <meta
          name="description"
          content="Explore rifas públicas ativas no RifaTudo, escolha seu número ou nome e participe."
        />
      </Head>

      <div className={style.page}>
        <Navbar />

        <section className={style.hero}>
          <div className={style.heroInner}>
            <span className={style.eyebrow}>Vitrine Pública</span>
            <h1 className={style.heroTitle}>Explore rifas ativas e escolha sua cota</h1>
            <p className={style.heroSubtitle}>
              Participe mesmo sem cadastro prévio: clique na rifa desejada, selecione
              seu número ou nome e garanta sua participação.
            </p>

            <form className={style.filtersBar} onSubmit={handleSubmit}>
              <input
                type="search"
                className={style.input}
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar por título, prêmio ou descrição..."
              />

              <select
                className={style.select}
                value={tipoCartela}
                onChange={(e) => {
                  setTipoCartela(e.target.value)
                  void aplicarFiltros(busca, e.target.value, tipoPremio)
                }}
                aria-label="Filtrar por tipo de cartela"
              >
                <option value="">Todas as cartelas</option>
                <option value="NUMBERS">Cartela de Números</option>
                <option value="NAMES">Cartela de Nomes</option>
              </select>

              <select
                className={style.select}
                value={tipoPremio}
                onChange={(e) => {
                  setTipoPremio(e.target.value)
                  void aplicarFiltros(busca, tipoCartela, e.target.value)
                }}
                aria-label="Filtrar por tipo de prêmio"
              >
                <option value="">Todos os prêmios</option>
                <option value="CASH">Prêmio em Dinheiro</option>
                <option value="OBJECT">Prêmio de Objeto</option>
              </select>

              <button type="submit" className={style.searchBtn} disabled={carregando}>
                {carregando ? 'Buscando...' : 'Filtrar'}
              </button>
            </form>
          </div>
        </section>

        <main className={style.container}>
          <p className={style.resultCount}>
            {rifas.length === 1
              ? '1 rifa pública disponível'
              : `${rifas.length} rifas públicas disponíveis`}
          </p>

          {rifas.length === 0 ? (
            <section className={style.emptyState}>
              <h2>Nenhuma rifa pública encontrada</h2>
              <p>
                Tente limpar os filtros de busca ou crie e publique sua própria rifa
                com visibilidade pública para aparecer aqui.
              </p>
              <Link href="/register" className={style.emptyCta}>
                Criar minha rifa agora
              </Link>
            </section>
          ) : (
            <section className={style.grid} aria-label="Lista de rifas públicas">
              {rifas.map((rifa) => {
                const imagemTema =
                  TEMAS_DISPONIVEIS.find((t) => t.id === rifa.themeKey)?.imagem ||
                  '/images/azulDegrade.jpg'
                const percentual =
                  rifa.totalTickets > 0
                    ? Math.round((rifa.counts.paid / rifa.totalTickets) * 100)
                    : 0

                return (
                  <article key={rifa.id} className={style.card}>
                    <div
                      className={style.banner}
                      style={{ backgroundImage: `url(${imagemTema})` }}
                    >
                      <span className={style.pill}>
                        {rifa.boardType === 'NUMBERS' ? 'Números' : 'Nomes'}
                      </span>
                      <span className={style.priceBadge}>
                        {formatarReal(rifa.ticketPrice)} / cota
                      </span>
                    </div>

                    <div className={style.cardBody}>
                      <h2 className={style.cardTitle}>{rifa.title}</h2>
                      <p className={style.cardPrize}>
                        Prêmio:{' '}
                        {rifa.prizeType === 'CASH' && rifa.prizeCashValue != null
                          ? formatarReal(rifa.prizeCashValue)
                          : rifa.prizeTitle || 'Objeto Especial'}
                      </p>
                      <p className={style.cardOwner}>Organizado por {rifa.ownerName}</p>

                      <div className={style.progressWrap}>
                        <div className={style.progressLabels}>
                          <span>
                            {rifa.counts.available} livres • {rifa.counts.reserved} pré-compra
                          </span>
                          <span>{percentual}% pagas</span>
                        </div>
                        <div className={style.progressTrack}>
                          <div
                            className={style.progressFill}
                            style={{ width: `${percentual}%` }}
                          />
                        </div>
                      </div>

                      <Link href={`/r/${rifa.slug}`} className={style.participateBtn}>
                        Participar da rifa →
                      </Link>
                    </div>
                  </article>
                )
              })}
            </section>
          )}
        </main>
      </div>
    </>
  )
}

export const getServerSideProps: GetServerSideProps<VitrineProps> = async () => {
  const rifas = await listarRifasPublicas()
  return {
    props: {
      rifasIniciais: rifas,
    },
  }
}
