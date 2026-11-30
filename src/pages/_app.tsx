import '@/styles/globals.css'
import type { AppProps } from 'next/app'
import { Plus_Jakarta_Sans } from 'next/font/google'

// Carrega a tipografia principal da plataforma otimizada pelo Next.js
const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  display: 'swap',
})

/**
 * Componente raiz da aplicação Next.js (Pages Router).
 * Aplica a fonte global e envolve todas as páginas do RifaTudo.
 */
export default function App({ Component, pageProps }: AppProps) {
  return (
    <div className={plusJakarta.className}>
      <Component {...pageProps} />
    </div>
  )
}
