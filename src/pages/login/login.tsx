import { ChangeEvent, FormEvent, useState } from 'react'
import Head from 'next/head'
import { useRouter } from 'next/router'
import Link from 'next/link'
import Image from 'next/image'
import style from '@/styles/login.module.css'

/**
 * Página de acesso à conta do organizador.
 * Nota: na Fase atual realiza o redirecionamento visual para o painel;
 * a autenticação real com Auth.js e PostgreSQL entra na Fase 1.
 */
export default function Login() {
  const router = useRouter()
  const [usuario, setUsuario] = useState('')
  const [senha, setSenha] = useState('')
  const [mostrarSenha, setMostrarSenha] = useState(false)
  const [erro, setErro] = useState('')

  const handleUsuarioChange = (event: ChangeEvent<HTMLInputElement>) => {
    setUsuario(event.target.value)
    if (erro) setErro('')
  }

  // Valida se o identificador foi preenchido antes de abrir o painel do organizador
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
    <>
      <Head>
        <title>Entrar — RifaTudo</title>
      </Head>

      <main className={style.back}>
        <div className={style.form_wrapper}>
          {/* Painel institucional lateral */}
          <aside className={style.brandPanel}>
            <div className={style.brandTop}>
              <div className={style.logoFrame}>
                <Image
                  src="/images/RifaTudo.png"
                  width={64}
                  height={64}
                  alt="Logo RifaTudo"
                  priority
                />
              </div>
              <span className={style.brandName}>
                Rifa<span>Tudo</span>
              </span>
            </div>

            <div className={style.brandCopy}>
              <h1>Gerencie suas rifas com praticidade e transparência</h1>
              <p>
                Configure temas, acompanhe reservas de cotas, confirme pagamentos
                via Pix e realize sorteios animados direto da plataforma.
              </p>
            </div>

            <ul className={style.brandList}>
              <li>
                <span className={style.checkBadge} aria-hidden="true">✓</span>
                Cartelas de números ou nomes em minutos
              </li>
              <li>
                <span className={style.checkBadge} aria-hidden="true">✓</span>
                Rifa pública na vitrine ou privada por link
              </li>
              <li>
                <span className={style.checkBadge} aria-hidden="true">✓</span>
                Sorteador automático animado e auditável
              </li>
            </ul>
          </aside>

          {/* Painel do formulário de acesso */}
          <section className={style.formPanel}>
            <Link href="/" className={style.backLink}>
              ← Voltar para o início
            </Link>

            <div className={style.formHeader}>
              <h2>Acesse sua conta</h2>
              <p>Entre para criar e acompanhar suas rifas virtuais.</p>
            </div>

            <form className={style.logForm} onSubmit={handleSubmit} noValidate>
              <div className={style.field}>
                <label htmlFor="userlogin">E-mail ou nome de usuário</label>
                <input
                  id="userlogin"
                  className={style.input}
                  type="text"
                  value={usuario}
                  onChange={handleUsuarioChange}
                  placeholder="ex.: fernando@email.com"
                  autoComplete="username"
                />
              </div>

              <div className={style.field}>
                <div className={style.fieldHeader}>
                  <label htmlFor="userpassword">Senha</label>
                  <Link href="#recuperar-senha" className={style.forgot}>
                    Esqueceu a senha?
                  </Link>
                </div>

                <div className={style.passwordBox}>
                  <input
                    id="userpassword"
                    className={style.input}
                    type={mostrarSenha ? 'text' : 'password'}
                    value={senha}
                    onChange={(e) => setSenha(e.target.value)}
                    placeholder="Digite sua senha"
                    autoComplete="current-password"
                  />
                  <button
                    type="button"
                    className={style.togglePassword}
                    onClick={() => setMostrarSenha((prev) => !prev)}
                  >
                    {mostrarSenha ? 'Ocultar' : 'Mostrar'}
                  </button>
                </div>
              </div>

              {erro && (
                <p className={style.error} role="alert">
                  {erro}
                </p>
              )}

              <button type="submit" className={style.submitBtn}>
                Entrar no painel
              </button>
            </form>

            <p className={style.register}>
              Ainda não tem conta? <Link href="#registro">Criar conta grátis</Link>
            </p>
          </section>
        </div>
      </main>
    </>
  )
}
