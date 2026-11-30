import Navbar from '@/components/navbar'
import Main from '@/components/main'

/**
 * Layout principal da página inicial combinando barra de navegação e conteúdo.
 */
export default function Layout() {
  return (
    <div>
      <Navbar />
      <Main />
    </div>
  )
}
