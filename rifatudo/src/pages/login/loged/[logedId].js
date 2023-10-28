import {useRouter} from 'next/router'
export default function Logado(){

    const router = useRouter()
    const Usuario = router.query.logedId


    return(
        <> 
        <h1>Usuario logado:{Usuario}</h1>

        <p>pagina de pessoa logada</p>
        </>
    )
}