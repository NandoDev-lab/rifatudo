import Link from 'next/link'
import Image from 'next/image'
import style from '@/styles/navbar.module.css'

// Propriedades esperadas pela barra de navegação do usuário autenticado
interface NavbarLogedProps {
  nome?: string
}

/**
 * Barra de navegação exibida dentro do painel do usuário.
 */
export default function Navbarloged({ nome }: NavbarLogedProps) {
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
        <Link href="/">Bem-vindo, {nome || 'Usuário'}</Link>
      </button>
    </nav>
  )
}
