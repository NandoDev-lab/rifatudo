import Link from 'next/link'
import Image from 'next/image'
import style from '../../styles/navbar.module.css'


export default function Navbarloged(props:any){
    return(
        <nav className={style.navbrand}>        
                <Image className={style.logo} src="/images/Rifatudo.png" width="100" height="70" alt='logo'/>
            <ul>
                <li><Link legacyBehavior href=""><a>Inicio</a></Link></li>
                <li><Link legacyBehavior href=""><a>Preço único</a></Link></li>
                <li><Link legacyBehavior href=""><a>Planos</a></Link></li>
                <li><Link legacyBehavior href=""><a>Termos</a></Link></li>
            </ul>
            <button><Link legacyBehavior href="/"><a>Bem vindo, {props.nome}</a></Link></button>
        </nav>
    )
}