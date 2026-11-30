import { useRouter } from 'next/router'
import Navbarloged from '@/components/Navbarloged'
import Menu from '@/components/menu'
import style from '@/styles/dashboard.module.css'

/**
 * Painel pessoal do usuário para configuração de rifas.
 * Nota: será substituído pela rota protegida /dashboard na Fase 1.
 */
export default function Logado() {
  const router = useRouter()
  const rawId = router.query.logedId
  const usuario = Array.isArray(rawId) ? rawId[0] : rawId

  return (
    <div>
      <Navbarloged nome={usuario} />
      <main className={style.dashboard}>
        <div className={style.dashboard_wrapper}>
          <Menu />
        </div>
      </main>
    </div>
  )
}
