import { Html, Head, Main, NextScript } from 'next/document'

/**
 * Documento HTML base renderizado no servidor pelo Next.js.
 * Define o idioma padrão da aplicação como Português do Brasil.
 */
export default function Document() {
  return (
    <Html lang="pt-BR">
      <Head />
      <body>
        <Main />
        <NextScript />
      </body>
    </Html>
  )
}
