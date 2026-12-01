import style from '@/styles/config.module.css'
import type { RascunhoRifa } from '@/components/menu'

// Sugestão pronta de 30 nomes populares para facilitar a criação de chá-rifas
const NOMES_SUGERIDOS = [
  'Alice', 'Arthur', 'Bernardo', 'Cecília', 'Davi',
  'Elena', 'Enzo', 'Gabriel', 'Gael', 'Heitor',
  'Helena', 'Isabella', 'João', 'Júlia', 'Laura',
  'Liz', 'Lorenzo', 'Lucas', 'Luísa', 'Maitê',
  'Manuela', 'Maria', 'Matheus', 'Miguel', 'Noah',
  'Pedro', 'Rafael', 'Samuel', 'Sophia', 'Theo',
]

// Extrai nomes únicos a partir de texto separado por quebra de linha ou vírgula
export function extrairNomesUnicos(texto: string): string[] {
  const vistos = new Set<string>()
  const lista: string[] = []

  for (const parte of texto.split(/[\n,;]+/)) {
    const limpo = parte.trim()
    const chave = limpo.toLowerCase()
    if (limpo && !vistos.has(chave)) {
      vistos.add(chave)
      lista.push(limpo)
    }
  }

  return lista
}

interface ConfigProps {
  rascunho: RascunhoRifa
  onAtualizar: (parcial: Partial<RascunhoRifa>) => void
}

/**
 * Etapa de configurações do sorteio: data prevista, formato de cartela
 * (números ou nomes) e até 3 regras opcionais exibidas aos participantes.
 */
export default function Config({ rascunho, onAtualizar }: ConfigProps) {
  const nomesContados = extrairNomesUnicos(rascunho.nomesPersonalizados).length

  const preencherSugestao = () => {
    onAtualizar({ nomesPersonalizados: NOMES_SUGERIDOS.join(', ') })
  }

  return (
    <div className={style.config}>
      <div className={style.header}>
        <h2>Configurações do sorteio</h2>
        <p>Defina quando será realizado o sorteio, o formato da cartela e as regras da sua campanha.</p>
      </div>

      <div className={style.topGrid}>
        <div className={style.field}>
          <label htmlFor="sorteio">Data prevista do sorteio</label>
          <input
            type="date"
            id="sorteio"
            name="sorteio"
            className={style.input}
            value={rascunho.dataSorteio}
            onChange={(e) => onAtualizar({ dataSorteio: e.target.value })}
          />
        </div>

        <div className={style.field}>
          <span className={style.groupLabel}>Tipo de cartela</span>
          <div className={style.boardGrid}>
            <button
              type="button"
              className={`${style.boardCard} ${
                rascunho.tipoCartela === 'numeros' ? style.boardCardActive : ''
              }`}
              onClick={() => onAtualizar({ tipoCartela: 'numeros' })}
            >
              <strong>Cartela de Números</strong>
              <span>De 10 em 10 (até 100 números • 10 grátis)</span>
            </button>

            <button
              type="button"
              className={`${style.boardCard} ${
                rascunho.tipoCartela === 'nomes' ? style.boardCardActive : ''
              }`}
              onClick={() => onAtualizar({ tipoCartela: 'nomes' })}
            >
              <strong>Cartela de Nomes</strong>
              <span>Ideal para chá-rifas e eventos</span>
            </button>
          </div>
        </div>
      </div>

      {/* Campo exibido quando o criador escolhe Cartela de Nomes */}
      {rascunho.tipoCartela === 'nomes' && (
        <div className={style.namesBox}>
          <div className={style.namesHeader}>
            <strong>Lista de nomes da cartela ({nomesContados} nomes válidos)</strong>
            <button
              type="button"
              className={style.suggestBtn}
              onClick={preencherSugestao}
            >
              Preencher 30 nomes sugeridos
            </button>
          </div>

          <textarea
            id="lista_nomes"
            className={style.namesTextarea}
            value={rascunho.nomesPersonalizados}
            onChange={(e) => onAtualizar({ nomesPersonalizados: e.target.value })}
            placeholder="Digite ou cole os nomes separados por vírgula ou um por linha. Ex.: Alice, Arthur, Helena, Miguel..."
          />

          <span className={style.namesHint}>
            Cada nome único gera uma cota exclusiva na cartela (mínimo 2 e máximo 100 nomes — até 10 grátis).
          </span>
        </div>
      )}

      <div className={style.rules}>
        <h3 className={style.rules_title}>Regras do Sorteio (opcional)</h3>
        <p className={style.rulesSubtitle}>
          Essas regras ficarão visíveis na página da rifa para evitar dúvidas dos participantes.
        </p>

        <div className={style.field}>
          <label htmlFor="regra1">Regra 1</label>
          <input
            type="text"
            id="regra1"
            name="regra1"
            className={style.input}
            value={rascunho.regra1}
            onChange={(e) => onAtualizar({ regra1: e.target.value })}
            placeholder="Ex.: O sorteio só será realizado quando a cartela estiver completa."
          />
        </div>

        <div className={style.field}>
          <label htmlFor="regra2">Regra 2</label>
          <input
            type="text"
            id="regra2"
            name="regra2"
            className={style.input}
            value={rascunho.regra2}
            onChange={(e) => onAtualizar({ regra2: e.target.value })}
            placeholder="Ex.: Os números só são confirmados após pagamento via Pix."
          />
        </div>

        <div className={style.field}>
          <label htmlFor="regra3">Regra 3</label>
          <input
            type="text"
            id="regra3"
            name="regra3"
            className={style.input}
            value={rascunho.regra3}
            onChange={(e) => onAtualizar({ regra3: e.target.value })}
            placeholder="Ex.: O prêmio será entregue diretamente ao ganhador."
          />
        </div>
      </div>
    </div>
  )
}
