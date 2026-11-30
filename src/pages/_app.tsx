import '@/styles/globals.css'
import type { AppProps } from 'next/app'

/**
 * Componente raiz da aplicação Next.js (Pages Router).
 * Envolve todas as páginas e importa os estilos globais.
 */
export default function App({ Component, pageProps }: AppProps) {
  return <Component {...pageProps} />
}
