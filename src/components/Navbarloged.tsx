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
 * Oferece acesso rápido a Minhas Rifas, Nova Rifa e logout via Auth.js.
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
        <Link href="/dashboard" className={style.brand} aria-label="RifaTudo — Painel do Organizador">
          <Image
            className={style.logo}
            src="/images/RifaTudo.png"
            width={160}
            height={80}
            alt="RifaTudo — Rifas Online"
            priority
          />
        </Link>

        <ul className={style.navLinks}>
          <li>
            <Link href="/dashboard">Minhas Rifas</Link>
          </li>
          <li>
            <Link href="/dashboard/nova-rifa">Nova Rifa</Link>
          </li>
          <li>
            <Link href="/rifas">Vitrine Pública</Link>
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
