import { FormEvent, useCallback, useEffect, useState } from 'react'
import type { GetServerSideProps } from 'next'
import Head from 'next/head'
import Link from 'next/link'
import { getServerSession } from 'next-auth/next'
import { authOptions } from '@/server/auth'
import { usuarioEhAdmin } from '@/server/authAdmin'
import { obterPainelMonitoramentoAdmin } from '@/server/services/queueService'
import Navbarloged from '@/components/Navbarloged'
import style from '@/styles/adminCapacity.module.css'

type SnapshotAdmin = Awaited<ReturnType<typeof obterPainelMonitoramentoAdmin>>

interface AdminCapacidadeProps {
  nomeUsuario: string
  autorizado: boolean
  dadosIniciais: SnapshotAdmin | null
}

/**
 * Painel Administrativo de Monitoramento de Capacidade e Filas (/admin/capacidade).
 * Acessível somente ao administrador da plataforma (User.role = ADMIN ou ADMIN_EMAILS).
 * Exibe visão geral em tempo real, métricas individuais por rifa, alertas operacionais
 * e controles dinâmicos para alterar os limites sem modificar o código-fonte.
 */
export default function AdminCapacidadePage({
  nomeUsuario,
  autorizado,
  dadosIniciais,
}: AdminCapacidadeProps) {
  const [dados, setDados] = useState<SnapshotAdmin | null>(dadosIniciais)
  const [autoRefresh, setAutoRefresh] = useState(true)
  const [carregando, setCarregando] = useState(false)
  const [salvandoGlobal, setSalvandoGlobal] = useState(false)
  const [executandoManutencao, setExecutandoManutencao] = useState(false)
  const [salvandoRifaId, setSalvandoRifaId] = useState<string | null>(null)
  const [mensagem, setMensagem] = useState('')
  const [erro, setErro] = useState('')

  // Campos editáveis de configuração global
  const [defaultRaffleLimit, setDefaultRaffleLimit] = useState(
    String(dadosIniciais?.config?.defaultRaffleLimit ?? 100)
  )
  const [globalMaxConcurrent, setGlobalMaxConcurrent] = useState(
    String(dadosIniciais?.config?.globalMaxConcurrent ?? 500)
  )
  const [grantTtlSeconds, setGrantTtlSeconds] = useState(
    String(dadosIniciais?.config?.grantTtlSeconds ?? 45)
  )
  const [waitingTtlSeconds, setWaitingTtlSeconds] = useState(
    String(dadosIniciais?.config?.waitingTtlSeconds ?? 90)
  )

  // Rascunhos inline de limites individuais por rifa
  const [limitesPorRifa, setLimitesPorRifa] = useState<Record<string, string>>(() => {
    const mapa: Record<string, string> = {}
    for (const r of dadosIniciais?.raffles ?? []) {
      mapa[r.id] = r.customLimit != null ? String(r.customLimit) : ''
    }
    return mapa
  })

  const recarregarMetricas = useCallback(async () => {
    if (!autorizado) return
    setCarregando(true)
    try {
      const resposta = await fetch(`/api/admin/capacity?t=${Date.now()}`, {
        cache: 'no-store',
      })
      const json = (await resposta.json()) as SnapshotAdmin & { error?: string }
      if (!resposta.ok) {
        setErro(json.error || 'Erro ao atualizar monitoramento.')
        return
      }
      setDados(json)
    } catch {
      setErro('Erro de conexão ao consultar métricas de capacidade.')
    } finally {
      setCarregando(false)
    }
  }, [autorizado])

  useEffect(() => {
    if (!autorizado || !autoRefresh) return
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        void recarregarMetricas()
      }
    }, 5000)
    return () => clearInterval(timer)
  }, [autorizado, autoRefresh, recarregarMetricas])

  const handleSalvarGlobal = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setErro('')
    setMensagem('')
    setSalvandoGlobal(true)

    try {
      const resposta = await fetch('/api/admin/capacity/config', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scope: 'global',
          defaultRaffleLimit: Number(defaultRaffleLimit),
          globalMaxConcurrent: Number(globalMaxConcurrent),
          grantTtlSeconds: Number(grantTtlSeconds),
          waitingTtlSeconds: Number(waitingTtlSeconds),
        }),
      })
      const json = (await resposta.json()) as { message?: string; error?: string }
      if (!resposta.ok) {
        setErro(json.error || 'Não foi possível atualizar os limites globais.')
        return
      }
      setMensagem(json.message || 'Configuração global atualizada!')
      await recarregarMetricas()
    } catch {
      setErro('Erro de conexão ao salvar configuração global.')
    } finally {
      setSalvandoGlobal(false)
    }
  }

  const handleSalvarLimiteRifa = async (
    raffleId: string,
    maxConcurrentOps: number | null
  ) => {
    setErro('')
    setMensagem('')
    setSalvandoRifaId(raffleId)

    try {
      const resposta = await fetch('/api/admin/capacity/config', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scope: 'raffle',
          raffleId,
          maxConcurrentOps,
        }),
      })
      const json = (await resposta.json()) as { message?: string; error?: string }
      if (!resposta.ok) {
        setErro(json.error || 'Não foi possível alterar o limite desta rifa.')
        return
      }
      setLimitesPorRifa((prev) => ({
        ...prev,
        [raffleId]: maxConcurrentOps == null ? '' : String(maxConcurrentOps),
      }))
      setMensagem(json.message || 'Limite da rifa atualizado!')
      await recarregarMetricas()
    } catch {
      setErro('Erro de conexão ao atualizar limite da rifa.')
    } finally {
      setSalvandoRifaId(null)
    }
  }

  const handleExecutarManutencao = async () => {
    setErro('')
    setMensagem('')
    setExecutandoManutencao(true)
    try {
      const resposta = await fetch('/api/admin/capacity', { method: 'POST' })
      const json = (await resposta.json()) as SnapshotAdmin & {
        message?: string
        error?: string
        maintenance?: {
          rafflesSynchronized: number
          admittedExpired: number
          waitingExpired: number
          promoted: number
          purgedOldEntries: number
        }
      }
      if (!resposta.ok) {
        setErro(json.error || 'Erro ao executar manutenção.')
        return
      }
      setDados(json)
      const m = json.maintenance
      setMensagem(
        m
          ? `Manutenção concluída: ${m.rafflesSynchronized} rifa(s) sincronizada(s), ${m.admittedExpired + m.waitingExpired} expiração(ões), ${m.promoted} promoção(ões), ${m.purgedOldEntries} registro(s) antigo(s) limpo(s).`
          : json.message || 'Manutenção concluída.'
      )
    } catch {
      setErro('Erro de conexão ao executar manutenção.')
    } finally {
      setExecutandoManutencao(false)
    }
  }

  if (!autorizado) {
    return (
      <>
        <Head>
          <title>Acesso Restrito — RifaTudo</title>
        </Head>
        <div className={style.page}>
          <Navbarloged nome={nomeUsuario} />
          <main className={style.container}>
            <section className={style.restrictedCard}>
              <h1>Acesso restrito ao administrador</h1>
              <p>
                Esta área de monitoramento e controle de capacidade é exclusiva para contas com
                permissão administrativa na plataforma RifaTudo.
              </p>
              <Link href="/dashboard" className={style.primaryBtn}>
                Voltar para Minhas Rifas
              </Link>
            </section>
          </main>
        </div>
      </>
    )
  }

  const overview = dados?.overview
  const utilizacaoGlobal = overview?.globalUtilizationPercent ?? 0
  const classeBarraGlobal =
    utilizacaoGlobal >= 90
      ? style.fillCritical
      : utilizacaoGlobal >= 75
      ? style.fillWarn
      : style.fillOk

  return (
    <>
      <Head>
        <title>Monitoramento de Capacidade e Filas — RifaTudo Admin</title>
      </Head>

      <div className={style.page}>
        <Navbarloged nome={nomeUsuario} isAdmin />

        <main className={style.container}>
          <header className={style.header}>
            <div>
              <h1>Monitoramento de Capacidade e Filas</h1>
              <p>
                Controle em tempo real das operações simultâneas por rifa, limite global de
                segurança, filas FIFO e alertas operacionais.
              </p>
            </div>

            <div className={style.headerActions}>
              <button
                type="button"
                className={style.secondaryBtn}
                onClick={() => setAutoRefresh((v) => !v)}
              >
                {autoRefresh ? 'Auto-atualizar: ON (5s)' : 'Auto-atualizar: OFF'}
              </button>
              <button
                type="button"
                className={style.secondaryBtn}
                disabled={carregando}
                onClick={() => void recarregarMetricas()}
              >
                {carregando ? 'Atualizando...' : 'Atualizar agora'}
              </button>
              <button
                type="button"
                className={style.primaryBtn}
                disabled={executandoManutencao}
                onClick={() => void handleExecutarManutencao()}
              >
                {executandoManutencao ? 'Executando...' : 'Executar limpeza/manutenção'}
              </button>
            </div>
          </header>

          {erro && (
            <p className={style.feedbackError} role="alert">
              {erro}
            </p>
          )}
          {mensagem && (
            <p className={style.feedbackSuccess} role="status">
              {mensagem}
            </p>
          )}

          {/* Visão geral */}
          <section className={style.metricsGrid} aria-label="Visão geral da plataforma">
            <div className={style.metricCard}>
              <span className={style.metricLabel}>Visitantes simultâneos (est.)</span>
              <strong className={style.metricValue}>
                {overview?.estimatedVisitors ?? 0}
              </strong>
              <span className={style.metricSub}>Navegação livre (últimos 60s)</span>
            </div>

            <div className={style.metricCard}>
              <span className={style.metricLabel}>Operações em andamento</span>
              <strong className={style.metricValue}>
                {overview?.activeOperations ?? 0}
              </strong>
              <span className={style.metricSub}>
                De {overview?.globalLimit ?? 500} no limite global
              </span>
            </div>

            <div className={style.metricCard}>
              <span className={style.metricLabel}>Aguardando nas filas</span>
              <strong className={style.metricValue}>{overview?.waitingTotal ?? 0}</strong>
              <span className={style.metricSub}>
                Em {overview?.rafflesWithActiveQueue ?? 0} rifa(s) com fila ativa
              </span>
            </div>

            <div className={style.metricCard}>
              <span className={style.metricLabel}>Uso da capacidade global</span>
              <strong className={style.metricValue}>{utilizacaoGlobal}%</strong>
              <div className={style.progressTrack}>
                <div
                  className={`${style.progressFill} ${classeBarraGlobal}`}
                  style={{ width: `${utilizacaoGlobal}%` }}
                />
              </div>
            </div>

            <div className={style.metricCard}>
              <span className={style.metricLabel}>Banco PostgreSQL</span>
              <strong className={style.metricValue}>
                {dados?.dbHealthy ? 'Saudável' : 'Erro'}
              </strong>
              <span className={style.metricSub}>
                Latência: {dados?.dbLatencyMs ?? 0} ms • Bloqueios 429 (5m):{' '}
                {overview?.rateLimitBlocksLast5Min ?? 0}
              </span>
            </div>
          </section>

          {/* Configuração global dinâmica */}
          <section className={style.card}>
            <div className={style.cardHeader}>
              <h2>Limites Globais de Segurança (Configuráveis sem código)</h2>
              <span className={`${style.badge} ${style.badgeNeutral}`}>
                Persistido no PostgreSQL
              </span>
            </div>

            <form className={style.configForm} onSubmit={handleSalvarGlobal}>
              <div className={style.field}>
                <label htmlFor="cfg_raffle_limit">Limite padrão por rifa</label>
                <input
                  id="cfg_raffle_limit"
                  type="number"
                  min={1}
                  max={5000}
                  className={style.input}
                  value={defaultRaffleLimit}
                  onChange={(e) => setDefaultRaffleLimit(e.target.value)}
                />
              </div>

              <div className={style.field}>
                <label htmlFor="cfg_global_limit">Limite global da plataforma</label>
                <input
                  id="cfg_global_limit"
                  type="number"
                  min={1}
                  max={20000}
                  className={style.input}
                  value={globalMaxConcurrent}
                  onChange={(e) => setGlobalMaxConcurrent(e.target.value)}
                />
              </div>

              <div className={style.field}>
                <label htmlFor="cfg_grant_ttl">TTL da vaga admitida (segundos)</label>
                <input
                  id="cfg_grant_ttl"
                  type="number"
                  min={10}
                  max={300}
                  className={style.input}
                  value={grantTtlSeconds}
                  onChange={(e) => setGrantTtlSeconds(e.target.value)}
                />
              </div>

              <div className={style.field}>
                <label htmlFor="cfg_wait_ttl">TTL de espera sem heartbeat (s)</label>
                <input
                  id="cfg_wait_ttl"
                  type="number"
                  min={20}
                  max={600}
                  className={style.input}
                  value={waitingTtlSeconds}
                  onChange={(e) => setWaitingTtlSeconds(e.target.value)}
                />
              </div>

              <button
                type="submit"
                className={style.primaryBtn}
                disabled={salvandoGlobal}
              >
                {salvandoGlobal ? 'Salvando...' : 'Salvar limites globais'}
              </button>
            </form>
          </section>

          {/* Métricas por rifa */}
          <section className={style.card}>
            <div className={style.cardHeader}>
              <h2>Capacidade e Fila por Rifa</h2>
              <span className={`${style.badge} ${style.badgeNeutral}`}>
                {dados?.raffles.length ?? 0} rifa(s) monitorada(s)
              </span>
            </div>

            {!dados || dados.raffles.length === 0 ? (
              <p className={style.emptyText}>Nenhuma rifa ativa ou em rascunho encontrada.</p>
            ) : (
              <div className={style.tableWrap}>
                <table className={style.table}>
                  <thead>
                    <tr>
                      <th>Rifa</th>
                      <th>Limite configurado</th>
                      <th>Em andamento</th>
                      <th>Aguardando</th>
                      <th>Maior fila</th>
                      <th>Concluídas</th>
                      <th>Expiradas</th>
                      <th>Alterar limite</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dados.raffles.map((rifa) => {
                      const valorDigitado = limitesPorRifa[rifa.id] ?? ''
                      const badgeClasse =
                        rifa.utilizationPercent >= 90
                          ? style.badgeCritical
                          : rifa.utilizationPercent >= 75
                          ? style.badgeWarn
                          : style.badgeOk

                      return (
                        <tr key={rifa.id}>
                          <td>
                            <strong>{rifa.title}</strong>
                            <div className={style.metricSub}>/{rifa.slug}</div>
                          </td>
                          <td>
                            <span className={`${style.badge} ${badgeClasse}`}>
                              {rifa.effectiveLimit}{' '}
                              {rifa.customLimit == null ? '(padrão)' : '(individual)'}
                            </span>
                          </td>
                          <td>
                            <strong>{rifa.activeOperations}</strong> ({rifa.utilizationPercent}%)
                          </td>
                          <td>{rifa.waitingCount}</td>
                          <td>{rifa.peakQueueSize}</td>
                          <td>{rifa.completedCount}</td>
                          <td>{rifa.expiredCount}</td>
                          <td>
                            <div className={style.inlineLimit}>
                              <input
                                type="number"
                                min={1}
                                max={5000}
                                placeholder={String(dados.config?.defaultRaffleLimit ?? 100)}
                                className={style.inputSmall}
                                value={valorDigitado}
                                onChange={(e) =>
                                  setLimitesPorRifa((prev) => ({
                                    ...prev,
                                    [rifa.id]: e.target.value,
                                  }))
                                }
                              />
                              <button
                                type="button"
                                className={style.smallBtn}
                                disabled={salvandoRifaId === rifa.id}
                                onClick={() => {
                                  const num = Number.parseInt(valorDigitado, 10)
                                  void handleSalvarLimiteRifa(
                                    rifa.id,
                                    Number.isFinite(num) && num >= 1 ? num : null
                                  )
                                }}
                              >
                                Salvar
                              </button>
                              {rifa.customLimit != null && (
                                <button
                                  type="button"
                                  className={style.smallBtn}
                                  disabled={salvandoRifaId === rifa.id}
                                  onClick={() => void handleSalvarLimiteRifa(rifa.id, null)}
                                >
                                  Padrão
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Alertas operacionais */}
          <section className={style.card}>
            <div className={style.cardHeader}>
              <h2>Alertas Operacionais</h2>
              <span className={`${style.badge} ${style.badgeNeutral}`}>
                {dados?.alerts.length ?? 0} registro(s)
              </span>
            </div>

            {!dados || dados.alerts.length === 0 ? (
              <p className={style.emptyText}>
                Nenhum alerta operacional registrado. Plataforma operando dentro dos limites.
              </p>
            ) : (
              <div className={style.alertList}>
                {dados.alerts.map((alerta) => (
                  <div
                    key={alerta.id}
                    className={`${style.alertItem} ${
                      alerta.severity === 'CRITICAL'
                        ? style.alertCritical
                        : alerta.severity === 'WARNING'
                        ? style.alertWarning
                        : ''
                    }`}
                  >
                    <div>
                      <strong>[{alerta.category}]</strong> {alerta.message}
                    </div>
                    <span className={style.metricSub}>
                      {new Date(alerta.createdAt).toLocaleString('pt-BR')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </main>
      </div>
    </>
  )
}

export const getServerSideProps: GetServerSideProps<AdminCapacidadeProps> = async (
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

  const autorizado = await usuarioEhAdmin(session.user.id, session.user.email)
  if (!autorizado) {
    context.res.statusCode = 403
    return {
      props: {
        nomeUsuario: session.user.name || session.user.email || 'Usuário',
        autorizado: false,
        dadosIniciais: null,
      },
    }
  }

  const dadosIniciais = await obterPainelMonitoramentoAdmin()

  return {
    props: {
      nomeUsuario: session.user.name || session.user.email || 'Administrador',
      autorizado: true,
      dadosIniciais,
    },
  }
}
