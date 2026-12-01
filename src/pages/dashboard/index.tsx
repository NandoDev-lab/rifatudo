import { useState } from 'react'
import type { GetServerSideProps } from 'next'
import Head from 'next/head'
import Link from 'next/link'
import { getServerSession } from 'next-auth/next'
import { authOptions } from '@/server/auth'
import {
  listarRifasDoOrganizador,
  type ResumoRifaOrganizador,
} from '@/server/services/raffleService'
import {
  obterStatusPlanoUsuario,
  type StatusPlanoUsuario,
} from '@/server/services/billingService'
import { TEMAS_DISPONIVEIS } from '@/components/theme'
import Navbarloged from '@/components/Navbarloged'
import PlatformBillingModal from '@/components/PlatformBillingModal'
import style from '@/styles/dashboard.module.css'

interface DashboardProps {
  nomeUsuario: string
  rifasIniciais: ResumoRifaOrganizador[]
  planoInicial: StatusPlanoUsuario
}

// Formata valores numéricos em Real Brasileiro (BRL)
function formatarReal(valor: number): string {
  return valor.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  })
}

/**
 * Painel principal do organizador (/dashboard).
 * Exibe métricas consolidadas e todas as rifas persistidas no PostgreSQL,
 * permitindo publicar, pausar, copiar o link, abrir a página pública ou excluir.
 */
export default function DashboardPage({
  nomeUsuario,
  rifasIniciais,
  planoInicial,
}: DashboardProps) {
  const [rifas, setRifas] = useState<ResumoRifaOrganizador[]>(rifasIniciais)
  const [plano, setPlano] = useState<StatusPlanoUsuario>(planoInicial)
  const [modalBilling, setModalBilling] = useState<{
    aberto: boolean
    raffleId?: string
    raffleTitle?: string
    totalTickets?: number
    singleChargeAmount?: number
  }>({ aberto: false })
  const [copiadoId, setCopiadoId] = useState<string | null>(null)
  const [ocupadoId, setOcupadoId] = useState<string | null>(null)
  const [erroAcao, setErroAcao] = useState('')

  // Métricas agregadas calculadas a partir das rifas persistidas
  const totalRifas = rifas.length
  const rifasAtivas = rifas.filter((r) => r.status === 'ACTIVE').length
  const totalCotas = rifas.reduce((acc, r) => acc + r.totalTickets, 0)
  const receitaTotal = rifas.reduce((acc, r) => acc + r.confirmedRevenue, 0)

  const handleCopiarLink = async (rifa: ResumoRifaOrganizador) => {
    if (typeof window === 'undefined') return
    const url = `${window.location.origin}/r/${rifa.slug}`
    try {
      await navigator.clipboard.writeText(url)
      setCopiadoId(rifa.id)
      setTimeout(() => setCopiadoId(null), 2200)
    } catch {
      setErroAcao('Não foi possível copiar automaticamente. Abra a página para copiar o link.')
    }
  }

  // Alterna o status da rifa entre Rascunho (DRAFT) e Publicada (ACTIVE)
  const handleAlternarStatus = async (rifa: ResumoRifaOrganizador) => {
    setErroAcao('')
    setOcupadoId(rifa.id)
    const novoStatus = rifa.status === 'ACTIVE' ? 'DRAFT' : 'ACTIVE'

    try {
      const resposta = await fetch(`/api/raffles/${rifa.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: novoStatus }),
      })

      const dados = (await resposta.json()) as {
        error?: string
        requiresPayment?: boolean
        totalTickets?: number
        expansionAmount?: number
      }
      if (resposta.status === 402 && dados.requiresPayment) {
        // Abre o checkout (expansão acima de 10 cotas ou Plano Pro) para liberar a publicação
        setModalBilling({
          aberto: true,
          raffleId: rifa.id,
          raffleTitle: rifa.title,
          totalTickets: dados.totalTickets ?? rifa.totalTickets,
          singleChargeAmount: dados.expansionAmount,
        })
        return
      }
      if (!resposta.ok) {
        setErroAcao(dados.error || 'Não foi possível alterar o status da rifa.')
        return
      }

      setRifas((lista) =>
        lista.map((item) =>
          item.id === rifa.id ? { ...item, status: novoStatus } : item
        )
      )
    } catch {
      setErroAcao('Erro de conexão ao atualizar a rifa.')
    } finally {
      setOcupadoId(null)
    }
  }

  // Remove a rifa do PostgreSQL (permitido enquanto não houver cotas pagas)
  const handleExcluir = async (rifa: ResumoRifaOrganizador) => {
    setErroAcao('')
    setOcupadoId(rifa.id)

    try {
      const resposta = await fetch(`/api/raffles/${rifa.id}`, {
        method: 'DELETE',
      })

      const dados = (await resposta.json()) as { error?: string }
      if (!resposta.ok) {
        setErroAcao(dados.error || 'Não foi possível excluir a rifa.')
        return
      }

      setRifas((lista) => lista.filter((item) => item.id !== rifa.id))
    } catch {
      setErroAcao('Erro de conexão ao excluir a rifa.')
    } finally {
      setOcupadoId(null)
    }
  }

  return (
    <>
      <Head>
        <title>Minhas Rifas — RifaTudo</title>
      </Head>

      <div>
        <Navbarloged nome={nomeUsuario} />

        <main className={style.dashboard}>
          <div className={style.pageHeader}>
            <div>
              <h1 className={style.pageTitle}>Minhas Rifas</h1>
              <p className={style.pageSubtitle}>
                Gerencie suas campanhas salvas no banco de dados, compartilhe links e acompanhe as cotas.
              </p>
            </div>

            <Link href="/dashboard/nova-rifa" className={style.primaryAction}>
              + Criar nova rifa
            </Link>
          </div>

          {/* Faixa de status da assinatura do organizador */}
          <section
            className={`${style.planBanner} ${
              plano.isProActive ? style.planBannerPro : ''
            }`}
          >
            <div>
              <h2>
                {plano.isProActive
                  ? '★ Plano Organizador Pro Ativo (até 100 cotas ilimitadas)'
                  : 'Plano Gratuito (Rifas ilimitadas grátis até 10 cotas)'}
              </h2>
              <p>
                {plano.isProActive && plano.planExpiresAt
                  ? `Rifas ilimitadas com até 100 números e expansão +10 instantânea liberadas até ${new Date(
                      plano.planExpiresAt
                    ).toLocaleDateString('pt-BR')}.`
                  : 'Crie e publique quantas rifas quiser com até 10 cotas grátis! Expanda de 10 em 10 até 100 números por R$ 5,00/bloco ou ative o Plano Pro (R$ 49,90/mês).'}
              </p>
            </div>

            {!plano.isProActive && (
              <button
                type="button"
                className={style.proBtn}
                onClick={() => setModalBilling({ aberto: true })}
              >
                Assinar Plano Pro (R$ 49,90/mês)
              </button>
            )}
          </section>

          {/* Métricas consolidadas do organizador */}
          <section className={style.metricsGrid} aria-label="Resumo geral">
            <div className={style.metricCard}>
              <span className={style.metricLabel}>Rifas criadas</span>
              <strong className={style.metricValue}>{totalRifas}</strong>
            </div>
            <div className={style.metricCard}>
              <span className={style.metricLabel}>Rifas ativas</span>
              <strong className={style.metricValue}>{rifasAtivas}</strong>
            </div>
            <div className={style.metricCard}>
              <span className={style.metricLabel}>Cotas geradas</span>
              <strong className={style.metricValue}>{totalCotas}</strong>
            </div>
            <div className={style.metricCard}>
              <span className={style.metricLabel}>Arrecadação confirmada</span>
              <strong className={style.metricValue}>{formatarReal(receitaTotal)}</strong>
            </div>
          </section>

          {erroAcao && (
            <p className={style.feedbackBanner} role="alert">
              {erroAcao}
            </p>
          )}

          {/* Lista de rifas ou estado vazio */}
          {rifas.length === 0 ? (
            <section className={style.emptyState}>
              <h2>Você ainda não publicou nenhuma rifa</h2>
              <p>
                Use nosso assistente em 4 etapas para escolher o tema, definir a cartela
                de números ou nomes, configurar o prêmio e gerar sua página personalizada.
              </p>
              <Link href="/dashboard/nova-rifa" className={style.primaryAction}>
                Criar minha primeira rifa
              </Link>
            </section>
          ) : (
            <section className={style.rafflesGrid} aria-label="Lista de rifas">
              {rifas.map((rifa) => {
                const imagemTema =
                  TEMAS_DISPONIVEIS.find((t) => t.id === rifa.themeKey)?.imagem ||
                  '/images/azulDegrade.jpg'
                const percentualPago =
                  rifa.totalTickets > 0
                    ? Math.round((rifa.counts.paid / rifa.totalTickets) * 100)
                    : 0
                const ocupada = ocupadoId === rifa.id

                return (
                  <article key={rifa.id} className={style.raffleCard}>
                    <div
                      className={style.raffleBanner}
                      style={{ backgroundImage: `url(${imagemTema})` }}
                    >
                      <div className={style.pillGroup}>
                        <span
                          className={`${style.pill} ${
                            rifa.status === 'ACTIVE'
                              ? style.pillActive
                              : style.pillDraft
                          }`}
                        >
                          {rifa.status === 'ACTIVE'
                            ? 'Publicada'
                            : rifa.status === 'COMPLETED'
                            ? 'Sorteada'
                            : 'Rascunho'}
                        </span>
                        <span className={`${style.pill} ${style.pillNeutral}`}>
                          {rifa.visibility === 'PUBLIC' ? 'Pública' : 'Privada'}
                        </span>
                      </div>

                      <div className={style.pillGroup}>
                        <span className={`${style.pill} ${style.pillNeutral}`}>
                          {rifa.boardType === 'NUMBERS' ? 'Números' : 'Nomes'}
                        </span>
                      </div>
                    </div>

                    <div className={style.raffleBody}>
                      <h2 className={style.raffleTitle}>{rifa.title}</h2>

                      <div className={style.raffleMeta}>
                        <span>Cota: {formatarReal(rifa.ticketPrice)}</span>
                        <span>•</span>
                        <span>
                          Prêmio:{' '}
                          {rifa.prizeType === 'CASH' && rifa.prizeCashValue != null
                            ? formatarReal(rifa.prizeCashValue)
                            : rifa.prizeTitle || 'Objeto'}
                        </span>
                      </div>

                      <div className={style.progressWrap}>
                        <div className={style.progressLabels}>
                          <span>
                            {rifa.counts.paid} pagas • {rifa.counts.reserved} reservadas •{' '}
                            {rifa.counts.available} livres
                          </span>
                          <span>{percentualPago}%</span>
                        </div>
                        <div className={style.progressTrack}>
                          <div
                            className={style.progressFill}
                            style={{ width: `${percentualPago}%` }}
                          />
                        </div>
                      </div>

                      <div className={style.cardActions}>
                        <Link
                          href={`/dashboard/rifas/${rifa.id}`}
                          className={`${style.actionBtn} ${style.actionBtnPrimary}`}
                        >
                          Gerenciar / Pix
                        </Link>

                        <Link
                          href={`/r/${rifa.slug}`}
                          className={style.actionBtn}
                        >
                          Abrir página
                        </Link>

                        <button
                          type="button"
                          className={style.actionBtn}
                          onClick={() => handleCopiarLink(rifa)}
                        >
                          {copiadoId === rifa.id ? 'Copiado!' : 'Copiar link'}
                        </button>

                        {rifa.status !== 'COMPLETED' && (
                          <Link
                            href={`/dashboard/rifas/${rifa.id}/editar`}
                            className={style.actionBtn}
                          >
                            Editar
                          </Link>
                        )}

                        {rifa.status !== 'COMPLETED' && (
                          <button
                            type="button"
                            className={style.actionBtn}
                            disabled={ocupada}
                            onClick={() => handleAlternarStatus(rifa)}
                          >
                            {rifa.status === 'ACTIVE' ? 'Pausar' : 'Publicar'}
                          </button>
                        )}

                        <button
                          type="button"
                          className={`${style.actionBtn} ${style.actionBtnDanger}`}
                          disabled={ocupada}
                          onClick={() => handleExcluir(rifa)}
                        >
                          Excluir
                        </button>
                      </div>
                    </div>
                  </article>
                )
              })}
            </section>
          )}
        </main>

        {/* Modal de Checkout da Plataforma (Expansão acima de 10 cotas ou Plano Organizador Pro) */}
        {modalBilling.aberto && (
          <PlatformBillingModal
            mode={modalBilling.raffleId ? 'PUBLISH' : 'PRO_ONLY'}
            raffleId={modalBilling.raffleId}
            raffleTitle={modalBilling.raffleTitle}
            totalTickets={modalBilling.totalTickets}
            singleChargeAmount={modalBilling.singleChargeAmount}
            onClose={() => setModalBilling({ aberto: false })}
            onPaymentConfirmed={(resultado) => {
              if (resultado.chargeType === 'PRO_PLAN') {
                setPlano({
                  planTier: 'PRO',
                  isProActive: true,
                  planExpiresAt: resultado.planExpiresAt,
                })
              }
              if (modalBilling.raffleId) {
                setRifas((lista) =>
                  lista.map((item) =>
                    item.id === modalBilling.raffleId
                      ? { ...item, status: 'ACTIVE', publicationPaid: true }
                      : item
                  )
                )
              }
              setModalBilling({ aberto: false })
            }}
          />
        )}
      </div>
    </>
  )
}

// Proteção no servidor + carregamento inicial das rifas do organizador direto do PostgreSQL
export const getServerSideProps: GetServerSideProps<DashboardProps> = async (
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

  const [rifas, plano] = await Promise.all([
    listarRifasDoOrganizador(session.user.id),
    obterStatusPlanoUsuario(session.user.id),
  ])

  return {
    props: {
      nomeUsuario: session.user.name || session.user.email || 'Organizador',
      rifasIniciais: rifas,
      planoInicial: plano,
    },
  }
}
