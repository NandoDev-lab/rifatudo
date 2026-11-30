import { Html, Head, Main, NextScript } from 'next/document'

/**
 * Documento HTML base renderizado no servidor pelo Next.js.
 * Define o idioma padrão (pt-BR) e o favicon oficial da marca RifaTudo.
 */
export default function Document() {
  return (
    <Html lang="pt-BR">
      <Head>
        <link rel="icon" href="/favicon.png" type="image/png" />
      </Head>
      <body>
        <Main />
        <NextScript />
      </body>
    </Html>
  )
}
