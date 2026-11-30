import style from '@/styles/premio.module.css'

interface CashProps {
  valor: string
  onChangeValor: (novoValor: string) => void
}

/**
 * Subformulário para informar o valor quando o prêmio da rifa é em dinheiro.
 */
export default function Cash({ valor, onChangeValor }: CashProps) {
  return (
    <div className={style.cashReward}>
      <label htmlFor="valor_premio">Valor do prêmio em dinheiro</label>

      <div className={style.currencyBox}>
        <span className={style.currencyPrefix}>R$</span>
        <input
          id="valor_premio"
          name="valor_premio"
          type="text"
          value={valor}
          onChange={(e) => onChangeValor(e.target.value)}
          placeholder="Ex.: 1.500,00"
        />
      </div>

      <span className={style.helperText}>
        O valor será exibido em destaque no topo da página da sua rifa.
      </span>
    </div>
  )
}
