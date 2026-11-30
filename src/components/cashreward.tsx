import style from '@/styles/premio.module.css'

/**
 * Campo para informar o valor do prêmio quando a premiação é em dinheiro.
 */
export default function Cash() {
  return (
    <div className={style.cashReward}>
      <label htmlFor="valor_premio">Prêmio</label>
      <input
        id="valor_premio"
        name="valor_premio"
        type="text"
        placeholder="Digite o valor do prêmio em dinheiro"
      />
    </div>
  )
}
