import '@/styles/globals.css'
import type { AppProps } from 'next/app'
import type { Session } from 'next-auth'
import { SessionProvider } from 'next-auth/react'
import { Plus_Jakarta_Sans } from 'next/font/google'

// Carrega a tipografia principal da plataforma otimizada pelo Next.js
const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  display: 'swap',
})

type AppPropsComSessao = AppProps<{
  session?: Session | null
}>

/**
 * Componente raiz da aplicação Next.js (Pages Router).
 * Envolve as páginas com o SessionProvider do Auth.js e aplica a fonte global.
 */
export default function App({
  Component,
  pageProps: { session, ...pageProps },
}: AppPropsComSessao) {
  return (
    <SessionProvider session={session}>
      <div className={plusJakarta.className}>
        <Component {...pageProps} />
      </div>
    </SessionProvider>
  )
}
