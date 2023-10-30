import Link from 'next/link'
import style from '../../styles/menu.module.css'
import  Image from 'next/image'
import Theme from '../components/theme'
import { useState } from 'react'

export default function Menu(){
 
    const renderChosen = (selection:any)=>{
        if (selection == 'tema'){
            return <Theme/>
        }       
    }
    const [selection, setSelection] = useState("")
    const handleSelection = (event:any)=>{
        setSelection(event.target.value) 
        console.log(selection)
        return selection
        
    }
    return(
        <>
        <div className={style.menu}>
            <button onClick={handleSelection} value='tema'><Image src="/images/temaicon.png" width={25} height={25} alt=''/>Tema de Fundo</button>
            <button onClick={handleSelection} name='config'><Image src="/images/configuracao.png" width={25} height={25} alt=''/>Configurações</button>
            <button onClick={handleSelection} name='premio'><Image src="/images/premioicon.png" width={25} height={25} alt=''/>Prêmios</button>
            <button onClick={handleSelection} name='dados'><Image src="/images/dadosicon.png" width={25} height={25} alt=''/>Dados da Rifa</button>
        </div>
         {renderChosen(selection)}
        </>
    )
}