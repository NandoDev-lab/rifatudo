import type { GetServerSideProps } from 'next'
import Head from 'next/head'
import { getServerSession } from 'next-auth/next'
import { authOptions } from '@/server/auth'
import Navbarloged from '@/components/Navbarloged'
import Menu from '@/components/menu'
import style from '@/styles/dashboard.module.css'

interface DashboardProps {
  nomeUsuario: string
}

/**
 * Painel protegido do organizador autenticado.
 * Só pode ser acessado com sessão válida verificada no servidor via Auth.js.
 */
export default function DashboardPage({ nomeUsuario }: DashboardProps) {
  return (
    <>
      <Head>
        <title>Painel do Organizador — RifaTudo</title>
      </Head>

      <div>
        <Navbarloged nome={nomeUsuario} />

        <main className={style.dashboard}>
          <div className={style.pageHeader}>
            <div>
              <h1 className={style.pageTitle}>Criar nova rifa</h1>
              <p className={style.pageSubtitle}>
                Personalize o visual, configure a cartela, defina o prêmio e os dados de publicação.
              </p>
            </div>

            <span className={style.statusBadge}>
              <span className={style.statusDot} aria-hidden="true" />
              Modo rascunho
            </span>
          </div>

          <section className={style.dashboard_wrapper}>
            <Menu />
          </section>
        </main>
      </div>
    </>
  )
}

// Proteção no servidor: redireciona usuários não autenticados para /login
export const getServerSideProps: GetServerSideProps<DashboardProps> = async (
  context
) => {
  const session = await getServerSession(context.req, context.res, authOptions)

  if (!session?.user) {
    return {
      redirect: {
        destination: '/login',
        permanent: false,
      },
    }
  }

  return {
    props: {
      nomeUsuario: session.user.name || session.user.email || 'Organizador',
    },
  }
}
