import Head from 'next/head'
import Link from 'next/link'
import Navbar from '@/components/navbar'
import style from '@/styles/institutional.module.css'

/**
 * Página 404 personalizada com a identidade visual do RifaTudo.
 */
export default function NotFoundPage() {
  return (
    <>
      <Head>
        <title>Página não encontrada — RifaTudo</title>
      </Head>

      <div className={style.page}>
        <Navbar />

        <main className={style.notFoundWrap}>
          <section className={style.notFoundCard}>
            <span className={style.notFoundCode}>404</span>
            <h1>Ops! Esta página ou rifa não foi encontrada</h1>
            <p>
              O link pode ter sido removido, estar incorreto ou ainda ser um rascunho privado do
              organizador.
            </p>
            <div className={style.notFoundActions}>
              <Link href="/rifas" className={style.ctaBtn}>
                Ver vitrine de rifas
              </Link>
              <Link href="/" className={style.secondaryBtn}>
                Voltar para o início
              </Link>
            </div>
          </section>
        </main>
      </div>
    </>
  )
}
