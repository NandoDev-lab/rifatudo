import Head from 'next/head'
import Layout from '@/components/layout'

/**
 * Página inicial pública da plataforma RifaTudo.
 */
export default function Home() {
  return (
    <>
      <Head>
        <title>RifaTudo — Crie e gerencie sua rifa virtual</title>
        <meta
          name="description"
          content="Plataforma para criação e gerenciamento de rifas virtuais com cartelas de números ou nomes."
        />
      </Head>
      <Layout />
    </>
  )
}
