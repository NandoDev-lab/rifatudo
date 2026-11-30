import Link from 'next/link'
import Image from 'next/image'
import { signOut } from 'next-auth/react'
import style from '@/styles/navbar.module.css'

// Propriedades esperadas pela barra de navegação do usuário autenticado
interface NavbarLogedProps {
  nome?: string
}

/**
 * Barra de navegação exibida no painel do organizador autenticado.
 * Mostra avatar com inicial do usuário e botão de logout integrado ao Auth.js.
 */
export default function Navbarloged({ nome }: NavbarLogedProps) {
  const nomeExibicao = nome?.trim() || 'Organizador'
  const inicial = nomeExibicao.charAt(0).toUpperCase()

  // Encerra a sessão de forma segura e redireciona para a página inicial
  const handleSair = () => {
    void signOut({ callbackUrl: '/' })
  }

  return (
    <header className={style.header}>
      <nav className={style.navbrand} aria-label="Navegação do painel">
        <Link href="/dashboard" className={style.brand}>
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
            <Link href="/#preco-unico">Preço único</Link>
          </li>
          <li>
            <Link href="/#planos">Planos</Link>
          </li>
          <li>
            <Link href="/#termos">Termos</Link>
          </li>
        </ul>

        <div className={style.actions}>
          <span className={style.userChip}>
            <span className={style.avatar} aria-hidden="true">
              {inicial}
            </span>
            <span>Olá, {nomeExibicao}</span>
          </span>

          <button type="button" onClick={handleSair} className={style.logoutLink}>
            Sair
          </button>
        </div>
      </nav>
    </header>
  )
}
