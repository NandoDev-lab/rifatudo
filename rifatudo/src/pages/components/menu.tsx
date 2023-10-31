import style from '../../styles/menu.module.css'
import  Image from 'next/image'
import Theme from '../components/theme'
import Config from './config'
import Premio from './premio'
import Dados from './dados'
import { useState } from 'react'

export default function Menu(){
 
   
    const [selection, setSelection] = useState("")
    const handleSelection = (event:any)=>{
        setSelection(event.target.value) 
        console.log(selection)
        return selection        
    }
    const renderChosen = (selection:any)=>{
        if (selection == 'tema'){
            return <Theme/>
        }
        if(selection == 'config'){
            return <Config/>
        }
        if (selection == 'premio'){
            return <Premio/>
        }  
        if(selection == 'dados'){
            return <Dados/>
        }     
    }

    return(
        <>
        <div className={style.menu}>
            <button onClick={handleSelection} value='tema'><Image src="/images/temaicon.png" width={25} height={25} alt=''/>Tema de Fundo</button>
            <button onClick={handleSelection} value='config'><Image src="/images/configuracao.png" width={25} height={25} alt=''/>Configurações</button>
            <button onClick={handleSelection} value='premio'><Image src="/images/premioicon.png" width={25} height={25} alt=''/>Prêmios</button>
            <button onClick={handleSelection} value='dados'><Image src="/images/dadosicon.png" width={25} height={25} alt=''/>Dados da Rifa</button>
        </div>
         {renderChosen(selection)}
        </>
    )
}