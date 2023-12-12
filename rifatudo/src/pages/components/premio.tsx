import { useState } from "react"
import Object from "./objectreward"
import Cash from "./cashreward"
import style from '../../styles/premio.module.css'

export default function Premio(props:any) {
    const chosenRender = (selected:any)=>{
        if (selected == 'objeto'){
            return <Object/>
        }
        if(selected == 'dinheiro'){
            return <Cash/>
        }
        
    }
    const [selected, setSelected] = useState("")
    const handleSelection = (event:any)=>{
        setSelected(event.target.value)
        console.log(selected)
    }
    return (
        <div className={style.reward}>
            <label htmlFor="">Selecione o tipo de Prêmio</label>
          <select onChange={handleSelection} name="premio" id="premio">
          <option value=""></option>
          <option onChange={handleSelection} value="dinheiro">Prêmio em Dinheiro</option>
          <option onChange={handleSelection} value="objeto">Prêmio de Objetos</option>
          </select>

          <div>{chosenRender(selected)}</div>
        
        </div>
    )
}