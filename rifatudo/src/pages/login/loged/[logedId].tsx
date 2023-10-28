import {useRouter} from 'next/router'
import Navbarloged from '../../components/Navbarloged'
import Link from 'next/link'

export default function Logado(){

    const router = useRouter()
    const Usuario = router.query.logedId


    return(
       <>
       <Navbarloged nome={Usuario} />
       <main>
        <div>
            
        </div>
       </main>
       </>
       
    )
}