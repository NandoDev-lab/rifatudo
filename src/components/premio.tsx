import ObjectReward from '@/components/objectreward'
import Cash from '@/components/cashreward'
import style from '@/styles/premio.module.css'
import type { RascunhoRifa } from '@/components/menu'

interface PremioProps {
  rascunho: RascunhoRifa
  onAtualizar: (parcial: Partial<RascunhoRifa>) => void
}

/**
 * Etapa de definição do prêmio da rifa (em dinheiro ou objeto físico com foto).
 */
export default function Premio({ rascunho, onAtualizar }: PremioProps) {
  return (
    <div className={style.reward}>
      <div className={style.header}>
        <h2>Defina o prêmio da rifa</h2>
        <p>Escolha se o ganhador receberá um valor em dinheiro ou um prêmio físico com foto.</p>
      </div>

      {/* Cartões táteis para alternar entre prêmio em dinheiro e objeto */}
      <div className={style.typeGrid}>
        <button
          type="button"
          className={`${style.typeCard} ${
            rascunho.tipoPremio === 'dinheiro' ? style.typeCardActive : ''
          }`}
          onClick={() => onAtualizar({ tipoPremio: 'dinheiro' })}
        >
          <span className={style.typeIcon} aria-hidden="true">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="12" y1="2" x2="12" y2="22" />
              <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
            </svg>
          </span>
          <div>
            <strong>Prêmio em Dinheiro</strong>
            <span>Informe o valor pago via Pix ou transferência</span>
          </div>
        </button>

        <button
          type="button"
          className={`${style.typeCard} ${
            rascunho.tipoPremio === 'objeto' ? style.typeCardActive : ''
          }`}
          onClick={() => onAtualizar({ tipoPremio: 'objeto' })}
        >
          <span className={style.typeIcon} aria-hidden="true">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="8" width="18" height="4" rx="1" />
              <path d="M12 8v13" />
              <path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7" />
              <path d="M7.5 8a2.5 2.5 0 0 1 0-5A4.8 8 0 0 1 12 8a4.8 8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5" />
            </svg>
          </span>
          <div>
            <strong>Prêmio de Objeto</strong>
            <span>Descreva o produto e envie uma foto ilustrativa</span>
          </div>
        </button>
      </div>

      {/* Renderização condicional do subformulário escolhido */}
      {rascunho.tipoPremio === 'dinheiro' ? (
        <Cash
          valor={rascunho.valorPremioDinheiro}
          onChangeValor={(valorPremioDinheiro) => onAtualizar({ valorPremioDinheiro })}
        />
      ) : (
        <ObjectReward
          nomeObjeto={rascunho.nomePremioObjeto}
          previewUrl={rascunho.imagemPremioUrl}
          nomeArquivo={rascunho.imagemPremioNome}
          onAtualizar={onAtualizar}
        />
      )}
    </div>
  )
}
