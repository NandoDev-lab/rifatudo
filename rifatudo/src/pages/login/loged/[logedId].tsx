import {useRouter} from 'next/router'
import Navbarloged from '../../components/Navbarloged'
import style from '../../../styles/dashboard.module.css'
import Menu from '../../components/menu'


export default function Logado(children:any){

    const router = useRouter()
    const Usuario = router.query.logedId


    return(
       <div>
       <Navbarloged nome={Usuario}/>
       <main className={style.dashboard}>
        <div className={style.dashboard_wrapper}>
           <Menu/>           
        </div>
       </main>
       </div>
       
    )
}