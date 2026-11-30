import { FormEvent, useState } from 'react'
import type { GetServerSideProps } from 'next'
import Head from 'next/head'
import { useRouter } from 'next/router'
import Link from 'next/link'
import Image from 'next/image'
import { getServerSession } from 'next-auth/next'
import { signIn } from 'next-auth/react'
import { authOptions } from '@/server/auth'
import style from '@/styles/login.module.css'

/**
 * Página real de login do RifaTudo integrada ao Auth.js (Credentials + PostgreSQL).
 */
export default function LoginPage() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [mostrarSenha, setMostrarSenha] = useState(false)
  const [carregando, setCarregando] = useState(false)
  const [erro, setErro] = useState('')

  // Envia credenciais para validação segura via Auth.js no servidor
  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setErro('')

    const emailLimpo = email.trim()
    if (!emailLimpo || !senha) {
      setErro('Informe seu e-mail e senha para entrar.')
      return
    }

    setCarregando(true)
    try {
      const resultado = await signIn('credentials', {
        redirect: false,
        email: emailLimpo,
        password: senha,
      })

      if (!resultado || resultado.error) {
        setErro('E-mail ou senha inválidos. Verifique seus dados e tente novamente.')
        return
      }

      await router.push('/dashboard')
    } catch {
      setErro('Não foi possível conectar ao servidor. Tente novamente.')
    } finally {
      setCarregando(false)
    }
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

          {/* Formulário de autenticação */}
          <section className={style.formPanel}>
            <Link href="/" className={style.backLink}>
              ← Voltar para o início
            </Link>

            <div className={style.formHeader}>
              <h2>Acesse sua conta</h2>
              <p>Entre com seu e-mail e senha cadastrados.</p>
            </div>

            <form className={style.logForm} onSubmit={handleSubmit} noValidate>
              <div className={style.field}>
                <label htmlFor="userlogin">E-mail</label>
                <input
                  id="userlogin"
                  className={style.input}
                  type="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value)
                    if (erro) setErro('')
                  }}
                  placeholder="ex.: fernando@email.com"
                  autoComplete="email"
                  disabled={carregando}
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
                    onChange={(e) => {
                      setSenha(e.target.value)
                      if (erro) setErro('')
                    }}
                    placeholder="Digite sua senha"
                    autoComplete="current-password"
                    disabled={carregando}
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

              <button type="submit" className={style.submitBtn} disabled={carregando}>
                {carregando ? 'Entrando...' : 'Entrar no painel'}
              </button>
            </form>

            <p className={style.register}>
              Ainda não tem conta? <Link href="/register">Criar conta grátis</Link>
            </p>
          </section>
        </div>
      </main>
    </>
  )
}

// Redireciona automaticamente para o painel se o usuário já estiver autenticado
export const getServerSideProps: GetServerSideProps = async (context) => {
  const session = await getServerSession(context.req, context.res, authOptions)

  if (session) {
    return {
      redirect: {
        destination: '/dashboard',
        permanent: false,
      },
    }
  }

  return { props: {} }
}
