import style from '@/styles/config.module.css'
import type { RascunhoRifa } from '@/components/menu'

interface ConfigProps {
  rascunho: RascunhoRifa
  onAtualizar: (parcial: Partial<RascunhoRifa>) => void
}

/**
 * Etapa de configurações do sorteio: data prevista, formato de cartela
 * (números ou nomes) e até 3 regras opcionais exibidas aos participantes.
 */
export default function Config({ rascunho, onAtualizar }: ConfigProps) {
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
              <span>Cotas numeradas (ex.: 001 a 100)</span>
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
