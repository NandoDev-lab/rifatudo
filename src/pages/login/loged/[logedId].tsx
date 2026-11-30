import Head from 'next/head'
import { useRouter } from 'next/router'
import Navbarloged from '@/components/Navbarloged'
import Menu from '@/components/menu'
import style from '@/styles/dashboard.module.css'

/**
 * Painel pessoal do organizador para criação e personalização de rifas.
 * Nota: será protegido por autenticação real em /dashboard na Fase 1.
 */
export default function Logado() {
  const router = useRouter()
  const rawId = router.query.logedId
  const usuario = Array.isArray(rawId) ? rawId[0] : rawId

  return (
    <>
      <Head>
        <title>Painel do Organizador — RifaTudo</title>
      </Head>

      <div>
        <Navbarloged nome={usuario} />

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
