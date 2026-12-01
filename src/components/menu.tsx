import { useState } from 'react'
import Link from 'next/link'
import style from '@/styles/menu.module.css'
import Theme from '@/components/theme'
import Config, { extrairNomesUnicos } from '@/components/config'
import Premio from '@/components/premio'
import Dados from '@/components/dados'
import PlatformBillingModal from '@/components/PlatformBillingModal'

// Abas ordenadas do assistente de criação de rifa
export type AbaMenu = 'tema' | 'config' | 'premio' | 'dados'

// Estado unificado do rascunho da rifa para preservar dados ao navegar entre abas
export interface RascunhoRifa {
  temaId: string
  dataSorteio: string
  tipoCartela: 'numeros' | 'nomes'
  nomesPersonalizados: string
  regra1: string
  regra2: string
  regra3: string
  tipoPremio: 'dinheiro' | 'objeto'
  valorPremioDinheiro: string
  nomePremioObjeto: string
  imagemPremioUrl: string | null
  imagemPremioNome: string
  titulo: string
  descricao: string
  precoCota: string
  quantidadeCotas: string
  visibilidade: 'PUBLICA' | 'PRIVADA'
  modoPagamento: 'MANUAL' | 'AUTOMATICO' | 'AMBOS'
  chavePix: string
}

interface RifaPublicadaResultado {
  id: string
  slug: string
  title: string
  status: string
  totalTickets: number
  expansionAmount?: number
}

// Metadados das 4 etapas do wizard
const ETAPAS: Array<{ id: AbaMenu; numero: string; titulo: string; subtitulo: string }> = [
  { id: 'tema', numero: '01', titulo: 'Tema de Fundo', subtitulo: 'Visual da página' },
  { id: 'config', numero: '02', titulo: 'Configurações', subtitulo: 'Cartela e regras' },
  { id: 'premio', numero: '03', titulo: 'Prêmios', subtitulo: 'Dinheiro ou objeto' },
  { id: 'dados', numero: '04', titulo: 'Dados da Rifa', subtitulo: 'Publicação e Pix' },
]

// Valores iniciais do rascunho da rifa
const RASCUNHO_INICIAL: RascunhoRifa = {
  temaId: 'azulDegrade',
  dataSorteio: '',
  tipoCartela: 'numeros',
  nomesPersonalizados: '',
  regra1: '',
  regra2: '',
  regra3: '',
  tipoPremio: 'dinheiro',
  valorPremioDinheiro: '',
  nomePremioObjeto: '',
  imagemPremioUrl: null,
  imagemPremioNome: '',
  titulo: '',
  descricao: '',
  precoCota: '10,00',
  quantidadeCotas: '10',
  visibilidade: 'PUBLICA',
  modoPagamento: 'AMBOS',
  chavePix: '',
}

/**
 * Assistente em 4 etapas para criação e publicação real de rifas no PostgreSQL.
 * Mantém o estado centralizado entre abas e envia o payload completo para POST /api/raffles.
 */
export default function Menu() {
  const [abaAtual, setAbaAtual] = useState<AbaMenu>('tema')
  const [rascunho, setRascunho] = useState<RascunhoRifa>(RASCUNHO_INICIAL)
  const [salvando, setSalvando] = useState(false)
  const [erroEnvio, setErroEnvio] = useState('')
  const [rifaCriada, setRifaCriada] = useState<RifaPublicadaResultado | null>(null)
  const [rifaAguardandoPagamento, setRifaAguardandoPagamento] =
    useState<RifaPublicadaResultado | null>(null)
  const [linkCopiado, setLinkCopiado] = useState(false)

  // Atualiza campos específicos do rascunho preservando os demais
  const atualizarRascunho = (parcial: Partial<RascunhoRifa>) => {
    setRascunho((anterior) => ({ ...anterior, ...parcial }))
    if (erroEnvio) setErroEnvio('')
  }

  const indiceAtual = ETAPAS.findIndex((etapa) => etapa.id === abaAtual)
  const ehPrimeiraEtapa = indiceAtual === 0
  const ehUltimaEtapa = indiceAtual === ETAPAS.length - 1

  const irParaAnterior = () => {
    if (!ehPrimeiraEtapa) {
      setAbaAtual(ETAPAS[indiceAtual - 1].id)
    }
  }

  const irParaProxima = () => {
    if (!ehUltimaEtapa) {
      setAbaAtual(ETAPAS[indiceAtual + 1].id)
    }
  }

  // Envia a rifa para persistência no PostgreSQL (como rascunho ou já publicada)
  const handlePersistirRifa = async (publishNow: boolean) => {
    setErroEnvio('')
    setSalvando(true)

    try {
      const customNames =
        rascunho.tipoCartela === 'nomes'
          ? extrairNomesUnicos(rascunho.nomesPersonalizados)
          : undefined

      const payload = {
        title: rascunho.titulo.trim(),
        description: rascunho.descricao.trim(),
        themeKey: rascunho.temaId,
        boardType: rascunho.tipoCartela === 'nomes' ? 'NAMES' : 'NUMBERS',
        prizeType: rascunho.tipoPremio === 'objeto' ? 'OBJECT' : 'CASH',
        prizeTitle:
          rascunho.tipoPremio === 'objeto'
            ? rascunho.nomePremioObjeto.trim()
            : undefined,
        prizeCashValue:
          rascunho.tipoPremio === 'dinheiro'
            ? rascunho.valorPremioDinheiro.trim()
            : null,
        prizeImageUrl:
          rascunho.tipoPremio === 'objeto' ? rascunho.imagemPremioUrl : null,
        ticketPrice: rascunho.precoCota.trim(),
        totalTickets:
          rascunho.tipoCartela === 'nomes'
            ? customNames?.length || 0
            : Number(rascunho.quantidadeCotas),
        customNames,
        visibility: rascunho.visibilidade === 'PRIVADA' ? 'UNLISTED' : 'PUBLIC',
        paymentMode:
          rascunho.modoPagamento === 'MANUAL'
            ? 'MANUAL'
            : rascunho.modoPagamento === 'AUTOMATICO'
            ? 'AUTO'
            : 'BOTH',
        manualPixKey: rascunho.chavePix.trim(),
        rules: [rascunho.regra1, rascunho.regra2, rascunho.regra3].filter(
          (regra) => regra.trim().length > 0
        ),
        drawDate: rascunho.dataSorteio || '',
        publishNow,
      }

      const resposta = await fetch('/api/raffles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      const dados = (await resposta.json()) as {
        error?: string
        requiresBilling?: boolean
        expansionAmount?: number
        raffle?: RifaPublicadaResultado
      }

      if (!resposta.ok || !dados.raffle) {
        setErroEnvio(dados.error || 'Não foi possível salvar a rifa.')
        return
      }

      if (dados.requiresBilling) {
        // Abre o checkout da plataforma (expansão acima de 10 cotas ou Plano Pro)
        setRifaAguardandoPagamento({
          ...dados.raffle,
          expansionAmount: dados.expansionAmount,
        })
        return
      }

      setRifaCriada(dados.raffle)
    } catch {
      setErroEnvio('Erro de conexão ao salvar a rifa. Verifique o servidor.')
    } finally {
      setSalvando(false)
    }
  }

  // Copia a URL pública da rifa recém-criada para a área de transferência
  const handleCopiarLink = async () => {
    if (!rifaCriada || typeof window === 'undefined') return
    const urlCompleta = `${window.location.origin}/r/${rifaCriada.slug}`
    try {
      await navigator.clipboard.writeText(urlCompleta)
      setLinkCopiado(true)
      setTimeout(() => setLinkCopiado(false), 2500)
    } catch {
      // Caso o navegador bloqueie clipboard, o usuário pode abrir direto pelo botão
    }
  }

  // Exibe confirmação imediata após persistência bem-sucedida
  if (rifaCriada) {
    const caminhoRifa = `/r/${rifaCriada.slug}`
    const ativa = rifaCriada.status === 'ACTIVE'

    return (
      <div className={style.successCard}>
        <div className={style.successIcon} aria-hidden="true">
          ✓
        </div>
        <h2>{ativa ? 'Rifa publicada com sucesso!' : 'Rascunho salvo no banco!'}</h2>
        <p>
          <strong>{rifaCriada.title}</strong> foi gravada no PostgreSQL com{' '}
          <strong>{rifaCriada.totalTickets} cotas</strong> geradas automaticamente.
        </p>

        <div className={style.linkBox}>
          <span>{caminhoRifa}</span>
          <button type="button" className={style.draftBtn} onClick={handleCopiarLink}>
            {linkCopiado ? 'Link copiado!' : 'Copiar link'}
          </button>
        </div>

        <div className={style.successActions}>
          <Link href={caminhoRifa} className={style.nextBtn}>
            Abrir página da rifa →
          </Link>
          <Link href="/dashboard" className={style.prevBtn}>
            Ir para Minhas Rifas
          </Link>
        </div>
      </div>
    )
  }

  // Renderiza o conteúdo correspondente à etapa selecionada
  const renderizarEtapa = () => {
    switch (abaAtual) {
      case 'tema':
        return (
          <Theme
            temaSelecionado={rascunho.temaId}
            onSelecionarTema={(temaId) => atualizarRascunho({ temaId })}
          />
        )
      case 'config':
        return <Config rascunho={rascunho} onAtualizar={atualizarRascunho} />
      case 'premio':
        return <Premio rascunho={rascunho} onAtualizar={atualizarRascunho} />
      case 'dados':
        return <Dados rascunho={rascunho} onAtualizar={atualizarRascunho} />
      default:
        return null
    }
  }

  return (
    <div>
      {/* Barra superior de etapas */}
      <div className={style.menuBar} role="tablist" aria-label="Etapas de criação da rifa">
        {ETAPAS.map((etapa) => {
          const ativa = abaAtual === etapa.id
          return (
            <button
              key={etapa.id}
              type="button"
              role="tab"
              aria-selected={ativa}
              onClick={() => setAbaAtual(etapa.id)}
              className={`${style.tabButton} ${ativa ? style.tabActive : ''}`}
            >
              <span className={style.stepBadge}>{etapa.numero}</span>
              <span className={style.tabMeta}>
                <span className={style.tabTitle}>{etapa.titulo}</span>
                <span className={style.tabHint}>{etapa.subtitulo}</span>
              </span>
            </button>
          )
        })}
      </div>

      {/* Área de conteúdo da etapa ativa */}
      <div className={style.contentArea} role="tabpanel">
        {renderizarEtapa()}
      </div>

      {/* Mensagem de erro de validação ou servidor */}
      {erroEnvio && (
        <p className={style.feedbackError} role="alert">
          {erroEnvio}
        </p>
      )}

      {/* Rodapé de navegação e ações de persistência */}
      <div className={style.wizardFooter}>
        <span className={style.footerInfo}>
          Etapa {indiceAtual + 1} de {ETAPAS.length} — {ETAPAS[indiceAtual].titulo}
        </span>

        <div className={style.footerActions}>
          <button
            type="button"
            className={style.prevBtn}
            onClick={irParaAnterior}
            disabled={ehPrimeiraEtapa || salvando}
          >
            ← Anterior
          </button>

          {!ehUltimaEtapa ? (
            <button type="button" className={style.nextBtn} onClick={irParaProxima}>
              Próxima etapa →
            </button>
          ) : (
            <>
              <button
                type="button"
                className={style.draftBtn}
                disabled={salvando}
                onClick={() => handlePersistirRifa(false)}
              >
                {salvando ? 'Salvando...' : 'Salvar rascunho'}
              </button>
              <button
                type="button"
                className={style.nextBtn}
                disabled={salvando}
                onClick={() => handlePersistirRifa(true)}
              >
                {salvando ? 'Publicando...' : 'Publicar rifa'}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Modal de Checkout da Plataforma (Expansão acima de 10 cotas ou Plano Pro) */}
      {rifaAguardandoPagamento && (
        <PlatformBillingModal
          mode="PUBLISH"
          raffleId={rifaAguardandoPagamento.id}
          raffleTitle={rifaAguardandoPagamento.title}
          totalTickets={rifaAguardandoPagamento.totalTickets}
          singleChargeAmount={rifaAguardandoPagamento.expansionAmount}
          onClose={() => {
            // Se fechar sem pagar, mantém salva em rascunho e exibe a tela de confirmação
            setRifaCriada(rifaAguardandoPagamento)
            setRifaAguardandoPagamento(null)
          }}
          onPaymentConfirmed={() => {
            setRifaCriada({
              ...rifaAguardandoPagamento,
              status: 'ACTIVE',
            })
            setRifaAguardandoPagamento(null)
          }}
        />
      )}
    </div>
  )
}
