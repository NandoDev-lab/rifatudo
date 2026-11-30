import style from '@/styles/config.module.css'

/**
 * Formulário de configurações gerais do sorteio: data, tipo de cartela e regras opcionais.
 */
export default function Config() {
  return (
    <div className={style.config}>
      <label htmlFor="sorteio">Escolha a data do Sorteio</label>
      <input type="date" id="sorteio" name="sorteio" />

      <label htmlFor="TipoCartela">Selecione o tipo de Cartela</label>
      <select name="Tipo" id="TipoCartela" defaultValue="">
        <option value="" disabled>
          Selecione uma opção...
        </option>
        <option value="nomes">Cartela de Nomes</option>
        <option value="numeros">Cartela de Números</option>
      </select>

      <div className={style.rules}>
        <h3 className={style.rules_title}>Regras do Sorteio (opcional)</h3>

        <label htmlFor="regra1">Regra 1</label>
        <input
          type="text"
          id="regra1"
          name="regra1"
          placeholder="Exemplo: O sorteio só será feito quando a cartela estiver completa."
        />

        <label htmlFor="regra2">Regra 2</label>
        <input
          type="text"
          id="regra2"
          name="regra2"
          placeholder="Exemplo: Os números só serão marcados com envio de comprovante do Pix ou transferência."
        />

        <label htmlFor="regra3">Regra 3</label>
        <input
          type="text"
          id="regra3"
          name="regra3"
          placeholder="Exemplo: O prêmio só será entregue diretamente para o ganhador."
        />
      </div>
    </div>
  )
}
