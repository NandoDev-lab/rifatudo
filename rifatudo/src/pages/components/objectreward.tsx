
import style from '../../styles/premio.module.css'
import { useState } from 'react'
import Image from 'next/image'


export default function Object(){  

    
    const [url, setUrl] = useState('') 
    const handleSelection = (event:any)=>{
        setUrl(event.target.value)
             
    }   
   const gotUrl = ()=>{
    console.log(url) 

   }
    return (
       <div className={style.object}>
            <label id='nomeImagem' htmlFor="foto_premio" tabIndex={0}>Cole aqui o Link de sua imagem Lightshot
                             
                <span></span>
                
            </label>
            <input  type="file" id="foto_premio" onChange={handleSelection} />  <button className={style.button} onClick={gotUrl}>clique para enviar</button>
            <Image className={style.premio} src={url} width={100} height={100} alt='preview' />
       </div>
    )
}