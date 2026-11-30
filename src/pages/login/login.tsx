import { ChangeEvent, FormEvent, useState } from 'react'
import { useRouter } from 'next/router'
import Link from 'next/link'
import Image from 'next/image'
import style from '@/styles/login.module.css'

/**
 * Página de acesso à conta do usuário.
 * Nota: na Fase 0 mantém o acesso simulado ao painel; a autenticação real
 * com Auth.js e PostgreSQL será implementada na Fase 1.
 */
export default function Login() {
  const router = useRouter()
  const [usuario, setUsuario] = useState('')
  const [erro, setErro] = useState('')

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    setUsuario(event.target.value)
    if (erro) setErro('')
  }

  // Valida se o campo foi preenchido antes de redirecionar para o painel do usuário
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const nomeLimpo = usuario.trim()

    if (!nomeLimpo) {
      setErro('Informe seu e-mail ou nome de usuário para entrar.')
      return
    }

    router.push(`/login/loged/${encodeURIComponent(nomeLimpo)}`)
  }

  return (
    <div className={style.back}>
      <div className={style.form_wrapper}>
        <div className={style.logImage}>
          <Image
            src="/images/RifaTudo.png"
            width={350}
            height={350}
            alt="Logo RifaTudo"
            priority
          />
        </div>

        <form className={style.logForm} onSubmit={handleSubmit}>
          <label htmlFor="userlogin">E-mail</label>
          <input
            id="userlogin"
            type="text"
            value={usuario}
            onChange={handleChange}
            placeholder="Digite seu e-mail"
          />

          <label htmlFor="userpassword">Senha</label>
          <input
            id="userpassword"
            type="password"
            placeholder="Digite sua senha"
          />

          {erro && <p className={style.error}>{erro}</p>}

          <button type="submit">Entrar</button>

          <p className={style.forgot}>Esqueceu a senha?</p>
          <p className={style.register}>
            Ainda não tem Login? <Link href="#registro">Registre-se</Link>
          </p>
        </form>
      </div>
    </div>
  )
}
