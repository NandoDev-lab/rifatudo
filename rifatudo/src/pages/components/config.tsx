import style from '../../styles/config.module.css'

export default function Config() {
    return (
        <div className={style.config}>
            <label htmlFor="">Escolha a data do Sorteio </label>
            <input type="date" id="sorteio" placeholder="Escolha a data do Sorteio" />
            <label htmlFor="">Selecione o tipo de Cartela</label>
            <select name="Tipo" id="TipoCartela" >
                <option value="0" selected></option>
                <option value="nomes">Cartela de Nomes</option>
                <option value="numeros">Cartela de Números</option>
            </select>
            <div className={style.rules}>
            <h3 className={style.rules_title}>Regras do Sorteio (opcional)</h3>
            <label htmlFor="">regra 1</label>
            <input type="text" name="regra1" placeholder="Exemplo: O sorteio só será feito quando a cartela estiver completa." />
            <label htmlFor="">regra 2</label>
            <input type="text" name="regra1" placeholder="Exemplo: Os números só serão marcados com envio de comprovante do Pix ou transferência" />
            <label htmlFor=""> regra 3</label>
            <input type="text" name="regra1" placeholder="O premio só será entregue diretamente para o Ganhador" />
            </div>
        </div>
    )
}