import type { GetServerSideProps } from 'next'
import Head from 'next/head'
import Link from 'next/link'
import { getServerSession } from 'next-auth/next'
import { authOptions } from '@/server/auth'
import Navbarloged from '@/components/Navbarloged'
import Menu from '@/components/menu'
import style from '@/styles/dashboard.module.css'

interface NovaRifaProps {
  nomeUsuario: string
}

/**
 * Página protegida para criação de uma nova rifa pelo assistente de 4 etapas.
 */
export default function NovaRifaPage({ nomeUsuario }: NovaRifaProps) {
  return (
    <>
      <Head>
        <title>Criar Nova Rifa — RifaTudo</title>
      </Head>

      <div>
        <Navbarloged nome={nomeUsuario} />

        <main className={style.dashboard}>
          <Link href="/dashboard" className={style.backLink}>
            ← Voltar para Minhas Rifas
          </Link>

          <div className={style.pageHeader}>
            <div>
              <h1 className={style.pageTitle}>Criar nova rifa</h1>
              <p className={style.pageSubtitle}>
                Personalize o tema, configure a cartela, defina o prêmio e publique no banco de dados.
              </p>
            </div>

            <span className={style.statusBadge}>
              <span className={style.statusDot} aria-hidden="true" />
              Assistente em 4 etapas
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

export const getServerSideProps: GetServerSideProps<NovaRifaProps> = async (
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
