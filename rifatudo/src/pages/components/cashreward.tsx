import style from '../../styles/premio.module.css'


export default function Cash(){
    return (
       <div className={style.cashReward}>
        <label htmlFor="">
           Prêmio          
        </label>
        <input type="text" placeholder="Digite o Valor do Prêmio em dinheiro"/>
       </div>
    )
}