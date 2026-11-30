import Link from 'next/link'
import Image from 'next/image'
import style from '@/styles/navbar.module.css'

/**
 * Barra de navegação principal exibida para visitantes.
 * Inclui identidade visual da marca, atalhos para seções e botão de acesso.
 */
export default function Navbar() {
  return (
    <header className={style.header}>
      <nav className={style.navbrand} aria-label="Navegação principal">
        <Link href="/" className={style.brand}>
          <span className={style.logoBox}>
            <Image
              className={style.logo}
              src="/images/RifaTudo.png"
              width={48}
              height={48}
              alt="Logo RifaTudo"
              priority
            />
          </span>
          <span>
            Rifa<span className={style.brandAccent}>Tudo</span>
          </span>
        </Link>

        <ul className={style.navLinks}>
          <li>
            <Link href="/">Início</Link>
          </li>
          <li>
            <Link href="#como-funciona">Como funciona</Link>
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

        <div className={style.actions}>
          <Link href="/login/login" className={style.ghostLink}>
            Entrar
          </Link>
          <Link href="/login/login" className={style.ctaButton}>
            Criar minha rifa
          </Link>
        </div>
      </nav>
    </header>
  )
}
