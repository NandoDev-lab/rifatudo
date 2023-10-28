import Link from 'next/link'
import Image from 'next/image'
import style from '../../styles/navbar.module.css'


export default function Navbar(){
    return(
        <nav className={style.navbrand}>        
                <Image className={style.logo} src="/images/Rifatudo.png" width="100" height="70" alt='logo'/>
            <ul>
                <li><Link legacyBehavior href=""><a>Inicio</a></Link></li>
                <li><Link legacyBehavior href=""><a>Preço único</a></Link></li>
                <li><Link legacyBehavior href=""><a>Planos</a></Link></li>
                <li><Link legacyBehavior href=""><a>Termos</a></Link></li>
            </ul>
            <button><Link legacyBehavior href="/login/login"><a>Acesse ou crie sua conta</a></Link></button>
        </nav>
    )
}