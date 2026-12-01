import { FormEvent, useState } from 'react'
import type { GetServerSideProps } from 'next'
import Head from 'next/head'
import Link from 'next/link'
import { getServerSession } from 'next-auth/next'
import { authOptions } from '@/server/auth'
import { prisma } from '@/server/db'
import Navbarloged from '@/components/Navbarloged'
import { TEMAS_DISPONIVEIS } from '@/components/theme'
import dashStyle from '@/styles/dashboard.module.css'
import dadosStyle from '@/styles/dados.module.css'

interface EditarRifaProps {
  nomeUsuario: string
  raffle: {
    id: string
    slug: string
    title: string
    description: string
    themeKey: string
    visibility: 'PUBLIC' | 'UNLISTED'
    paymentMode: 'MANUAL' | 'AUTO' | 'BOTH'
    manualPixKey: string
    drawDate: string
    rules: string[]
    status: string
  }
}

/**
 * Página de edição de uma rifa já criada (/dashboard/rifas/[id]/editar).
 * Permite atualizar título, descrição, tema, visibilidade, Pix, regras e data do sorteio
 * (reagendando automaticamente os lembretes por e-mail já programados).
 */
export default function EditarRifaPage({ nomeUsuario, raffle }: EditarRifaProps) {
  const [title, setTitle] = useState(raffle.title)
  const [description, setDescription] = useState(raffle.description)
  const [themeKey, setThemeKey] = useState(raffle.themeKey)
  const [visibility, setVisibility] = useState<'PUBLIC' | 'UNLISTED'>(
    raffle.visibility
  )
  const [paymentMode, setPaymentMode] = useState<'MANUAL' | 'AUTO' | 'BOTH'>(
    raffle.paymentMode
  )
  const [manualPixKey, setManualPixKey] = useState(raffle.manualPixKey)
  const [drawDate, setDrawDate] = useState(raffle.drawDate)
  const [regra1, setRegra1] = useState(raffle.rules[0] || '')
  const [regra2, setRegra2] = useState(raffle.rules[1] || '')
  const [regra3, setRegra3] = useState(raffle.rules[2] || '')

  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')
  const [sucesso, setSucesso] = useState('')

  const handleSalvar = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setErro('')
    setSucesso('')
    setSalvando(true)

    try {
      const resposta = await fetch(`/api/raffles/${raffle.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          themeKey,
          visibility,
          paymentMode,
          manualPixKey: manualPixKey.trim(),
          drawDate: drawDate || null,
          rules: [regra1, regra2, regra3].filter((r) => r.trim().length > 0),
        }),
      })

      const dados = (await resposta.json()) as {
        message?: string
        error?: string
        remindersUpdated?: {
          atualizados: number
          criados: number
          cancelados: number
        } | null
      }

      if (!resposta.ok) {
        setErro(dados.error || 'Não foi possível salvar as alterações.')
        return
      }

      const infoLembretes = dados.remindersUpdated
        ? ` (${dados.remindersUpdated.atualizados + dados.remindersUpdated.criados} lembrete(s) de sorteio sincronizado(s)).`
        : ''
      setSucesso(`${dados.message || 'Alterações salvas!'}${infoLembretes}`)
    } catch {
      setErro('Erro de conexão ao salvar alterações.')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <>
      <Head>
        <title>Editar Rifa: {raffle.title} — RifaTudo</title>
      </Head>

      <div>
        <Navbarloged nome={nomeUsuario} />

        <main className={dashStyle.dashboard}>
          <Link href={`/dashboard/rifas/${raffle.id}`} className={dashStyle.backLink}>
            ← Voltar para Gestão da Rifa
          </Link>

          <div className={dashStyle.pageHeader}>
            <div>
              <h1 className={dashStyle.pageTitle}>Editar rifa</h1>
              <p className={dashStyle.pageSubtitle}>
                Alterar a data do sorteio reagenda automaticamente todos os lembretes por e-mail pendentes.
              </p>
            </div>

            <Link href={`/r/${raffle.slug}`} className={dashStyle.primaryAction}>
              Ver página pública →
            </Link>
          </div>

          <section className={dashStyle.dashboard_wrapper}>
            <form
              onSubmit={handleSalvar}
              className={dadosStyle.wrapper}
              style={{ padding: '2rem' }}
            >
              <div className={dadosStyle.formGrid}>
                <div className={`${dadosStyle.field} ${dadosStyle.fullWidth}`}>
                  <label htmlFor="edit_title">Título da rifa</label>
                  <input
                    id="edit_title"
                    type="text"
                    className={dadosStyle.input}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    disabled={salvando}
                  />
                </div>

                <div className={`${dadosStyle.field} ${dadosStyle.fullWidth}`}>
                  <label htmlFor="edit_desc">Descrição</label>
                  <textarea
                    id="edit_desc"
                    className={dadosStyle.textarea}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    disabled={salvando}
                  />
                </div>

                <div className={dadosStyle.field}>
                  <label htmlFor="edit_tema">Tema visual de fundo</label>
                  <select
                    id="edit_tema"
                    className={dadosStyle.input}
                    value={themeKey}
                    onChange={(e) => setThemeKey(e.target.value)}
                    disabled={salvando}
                  >
                    {TEMAS_DISPONIVEIS.map((tema) => (
                      <option key={tema.id} value={tema.id}>
                        {tema.nome}
                      </option>
                    ))}
                  </select>
                </div>

                <div className={dadosStyle.field}>
                  <label htmlFor="edit_date">Data prevista do sorteio</label>
                  <input
                    id="edit_date"
                    type="date"
                    className={dadosStyle.input}
                    value={drawDate}
                    onChange={(e) => setDrawDate(e.target.value)}
                    disabled={salvando}
                  />
                </div>

                <div className={`${dadosStyle.field} ${dadosStyle.fullWidth}`}>
                  <label>Visibilidade</label>
                  <div className={dadosStyle.optionGrid}>
                    <button
                      type="button"
                      className={`${dadosStyle.optionCard} ${
                        visibility === 'PUBLIC' ? dadosStyle.optionCardActive : ''
                      }`}
                      onClick={() => setVisibility('PUBLIC')}
                    >
                      <strong>Pública (Vitrine + Link)</strong>
                      <span>Visível em /rifas e compartilhável via link.</span>
                    </button>

                    <button
                      type="button"
                      className={`${dadosStyle.optionCard} ${
                        visibility === 'UNLISTED' ? dadosStyle.optionCardActive : ''
                      }`}
                      onClick={() => setVisibility('UNLISTED')}
                    >
                      <strong>Privada (Somente Link)</strong>
                      <span>Oculta da vitrine pública; acesso só por link direto.</span>
                    </button>
                  </div>
                </div>

                <div className={`${dadosStyle.field} ${dadosStyle.fullWidth}`}>
                  <label>Modalidade Pix</label>
                  <div className={dadosStyle.optionGridThree}>
                    {(
                      [
                        ['MANUAL', 'Pix Manual', 'Comprovante + aprovação'],
                        ['AUTO', 'Pix Automático', 'Baixa instantânea'],
                        ['BOTH', 'Ambos (Híbrido)', 'Automático + Manual'],
                      ] as Array<['MANUAL' | 'AUTO' | 'BOTH', string, string]>
                    ).map(([chave, rotulo, desc]) => (
                      <button
                        key={chave}
                        type="button"
                        className={`${dadosStyle.optionCard} ${
                          paymentMode === chave ? dadosStyle.optionCardActive : ''
                        }`}
                        onClick={() => setPaymentMode(chave)}
                      >
                        <strong>{rotulo}</strong>
                        <span>{desc}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {(paymentMode === 'MANUAL' || paymentMode === 'BOTH') && (
                  <div className={`${dadosStyle.field} ${dadosStyle.fullWidth}`}>
                    <label htmlFor="edit_pix">Chave Pix do organizador</label>
                    <input
                      id="edit_pix"
                      type="text"
                      className={dadosStyle.input}
                      value={manualPixKey}
                      onChange={(e) => setManualPixKey(e.target.value)}
                      disabled={salvando}
                    />
                  </div>
                )}

                <div className={`${dadosStyle.field} ${dadosStyle.fullWidth}`}>
                  <label htmlFor="edit_r1">Regra 1 (opcional)</label>
                  <input
                    id="edit_r1"
                    type="text"
                    className={dadosStyle.input}
                    value={regra1}
                    onChange={(e) => setRegra1(e.target.value)}
                    disabled={salvando}
                  />
                </div>

                <div className={`${dadosStyle.field} ${dadosStyle.fullWidth}`}>
                  <label htmlFor="edit_r2">Regra 2 (opcional)</label>
                  <input
                    id="edit_r2"
                    type="text"
                    className={dadosStyle.input}
                    value={regra2}
                    onChange={(e) => setRegra2(e.target.value)}
                    disabled={salvando}
                  />
                </div>

                <div className={`${dadosStyle.field} ${dadosStyle.fullWidth}`}>
                  <label htmlFor="edit_r3">Regra 3 (opcional)</label>
                  <input
                    id="edit_r3"
                    type="text"
                    className={dadosStyle.input}
                    value={regra3}
                    onChange={(e) => setRegra3(e.target.value)}
                    disabled={salvando}
                  />
                </div>
              </div>

              {erro && (
                <p className={dashStyle.feedbackBanner} role="alert">
                  {erro}
                </p>
              )}

              {sucesso && (
                <p
                  role="status"
                  style={{
                    padding: '0.85rem 1rem',
                    borderRadius: '12px',
                    background: 'var(--success-bg)',
                    border: '1px solid #a7f3d0',
                    color: 'var(--success-text)',
                    fontWeight: 700,
                    fontSize: '0.9rem',
                  }}
                >
                  {sucesso}
                </p>
              )}

              <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
                <Link href="/dashboard" className={dashStyle.actionBtn}>
                  Cancelar
                </Link>
                <button
                  type="submit"
                  className={dashStyle.primaryAction}
                  style={{ border: 'none', cursor: 'pointer' }}
                  disabled={salvando}
                >
                  {salvando ? 'Salvando...' : 'Salvar alterações'}
                </button>
              </div>
            </form>
          </section>
        </main>
      </div>
    </>
  )
}

export const getServerSideProps: GetServerSideProps<EditarRifaProps> = async (
  context
) => {
  const session = await getServerSession(context.req, context.res, authOptions)
  if (!session?.user?.id) {
    return { redirect: { destination: '/login', permanent: false } }
  }

  const raffleId = Array.isArray(context.params?.id)
    ? context.params?.id[0]
    : context.params?.id

  if (!raffleId) return { notFound: true }

  const rifa = await prisma.raffle.findUnique({ where: { id: raffleId } })
  if (!rifa || rifa.ownerId !== session.user.id) return { notFound: true }

  if (rifa.status === 'COMPLETED') {
    return {
      redirect: {
        destination: `/dashboard/rifas/${rifa.id}`,
        permanent: false,
      },
    }
  }

  const regras = Array.isArray(rifa.rules)
    ? rifa.rules.filter((item): item is string => typeof item === 'string')
    : []

  return {
    props: {
      nomeUsuario: session.user.name || session.user.email || 'Organizador',
      raffle: {
        id: rifa.id,
        slug: rifa.slug,
        title: rifa.title,
        description: rifa.description || '',
        themeKey: rifa.themeKey,
        visibility: rifa.visibility,
        paymentMode: rifa.paymentMode,
        manualPixKey: rifa.manualPixKey || '',
        drawDate: rifa.drawDate ? rifa.drawDate.toISOString().slice(0, 10) : '',
        rules: regras,
        status: rifa.status,
      },
    },
  }
}
