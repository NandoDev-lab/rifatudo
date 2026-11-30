import { useEffect, useRef, useState } from 'react'
import style from '@/styles/menu.module.css'
import Theme from '@/components/theme'
import Config from '@/components/config'
import Premio from '@/components/premio'
import Dados from '@/components/dados'

// Abas ordenadas do assistente de criação de rifa
export type AbaMenu = 'tema' | 'config' | 'premio' | 'dados'

// Estado unificado do rascunho da rifa para preservar dados ao navegar entre abas
export interface RascunhoRifa {
  temaId: string
  dataSorteio: string
  tipoCartela: 'numeros' | 'nomes'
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
  quantidadeCotas: '100',
  visibilidade: 'PUBLICA',
  modoPagamento: 'AMBOS',
  chavePix: '',
}

/**
 * Assistente em 4 etapas para criação e personalização da rifa.
 * Mantém o estado do rascunho centralizado para não perder informações entre abas.
 */
export default function Menu() {
  const [abaAtual, setAbaAtual] = useState<AbaMenu>('tema')
  const [rascunho, setRascunho] = useState<RascunhoRifa>(RASCUNHO_INICIAL)
  const imagemUrlRef = useRef<string | null>(null)

  // Mantém referência atualizada para liberar a URL temporária da imagem ao sair da página
  useEffect(() => {
    imagemUrlRef.current = rascunho.imagemPremioUrl
  }, [rascunho.imagemPremioUrl])

  useEffect(() => {
    return () => {
      if (imagemUrlRef.current) {
        URL.revokeObjectURL(imagemUrlRef.current)
      }
    }
  }, [])

  // Atualiza campos específicos do rascunho preservando os demais
  const atualizarRascunho = (parcial: Partial<RascunhoRifa>) => {
    setRascunho((anterior) => ({ ...anterior, ...parcial }))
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

      {/* Rodapé de navegação entre etapas */}
      <div className={style.wizardFooter}>
        <span className={style.footerInfo}>
          Etapa {indiceAtual + 1} de {ETAPAS.length} — {ETAPAS[indiceAtual].titulo}
        </span>

        <div className={style.footerActions}>
          <button
            type="button"
            className={style.prevBtn}
            onClick={irParaAnterior}
            disabled={ehPrimeiraEtapa}
          >
            ← Anterior
          </button>

          {!ehUltimaEtapa ? (
            <button type="button" className={style.nextBtn} onClick={irParaProxima}>
              Próxima etapa →
            </button>
          ) : (
            <button
              type="button"
              className={style.nextBtn}
              onClick={() => setAbaAtual('tema')}
              title="A publicação no banco de dados será habilitada na Fase 2"
            >
              Revisar desde o início
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
