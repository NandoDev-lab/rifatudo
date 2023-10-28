import style from '../../styles/login.module.css'
import Link from 'next/link'
import Image from 'next/image'
import { useState } from 'react' 


export default function Login(){  
    const [Usuario, setUsuario]=useState("")
    const handleChange= (event:any)=>{
        setUsuario(event.target.value)
    }
    console.log(Usuario)
    return(
        <div className={style.back}>
            <div className={style.form_wrapper}>
                <div className={style.logImage}>
                    <Image src="/images/Rifatudo.png" width='350' height='350' alt=""/>
                </div>

                <div className={style.logForm}>
                  
                    <label htmlFor="userlogin" >E-mail</label>
                    <input type="text" onChange={handleChange} placeholder='Digite seu e-mail' />
                    <label htmlFor="userpassword">Senha</label>
                    <input type="password" placeholder='Digite sua senha' />
                    <button><Link legacyBehavior href={`/login/loged/${Usuario}`} ><a>Entrar</a></Link></button>
                    <p className={style.forgot}>Esqueceu a senha?</p>
                    <p className={style.register}>Ainda não tem Login? <Link legacyBehavior href="" ><a>Registre-se</a></Link></p>
                </div>
            </div>
        </div>
    )
}