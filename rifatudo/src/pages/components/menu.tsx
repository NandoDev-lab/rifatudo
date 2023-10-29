import Link from 'next/link'
import style from '../../styles/menu.module.css'
import  Image from 'next/image'

export default function Menu(){
    return(
        <div className={style.menu}>
            <button><Image src="" width={30} height={30} alt=''/><Link legacyBehavior href=''><a>Tema de Fundo</a></Link></button>
            <button><Image src="" width={30} height={30} alt=''/><Link legacyBehavior href=''><a>Configurações</a></Link></button>
            <button><Image src="" width={30} height={30} alt=''/><Link legacyBehavior href=''><a>Prêmios</a></Link></button>
            <button><Image src="" width={30} height={30} alt=''/><Link legacyBehavior href=''><a>Dados da Rifa</a></Link></button>
        </div>
    )
}