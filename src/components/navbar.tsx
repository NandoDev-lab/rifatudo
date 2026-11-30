import Link from 'next/link'
import Image from 'next/image'
import style from '@/styles/navbar.module.css'

/**
 * Barra de navegação exibida para visitantes (não autenticados).
 * Os links institucionais serão conectados às respectivas páginas nas próximas fases.
 */
export default function Navbar() {
  return (
    <nav className={style.navbrand}>
      <Link href="/">
        <Image
          className={style.logo}
          src="/images/RifaTudo.png"
          width={100}
          height={70}
          alt="Logo RifaTudo"
          priority
        />
      </Link>

      <ul>
        <li>
          <Link href="/">Início</Link>
        </li>
        <li>
          <Link href="#preco-unico">Preço único</Link>
        </li>
        <li>
          <Link href="#planos">Planos</Link>
        </li>
        <li>
          <Link href="#termos">Termos</Link>
        </li>
      </ul>

      <button type="button">
        <Link href="/login/login">Acesse ou crie sua conta</Link>
      </button>
    </nav>
  )
}
