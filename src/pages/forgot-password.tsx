import { FormEvent, useState } from 'react'
import Head from 'next/head'
import Link from 'next/link'
import Image from 'next/image'
import style from '@/styles/login.module.css'

/**
 * Página "Esqueci minha senha" (/forgot-password).
 * Envia por e-mail um link temporário (30 min) para redefinição segura da senha.
 */
export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState('')
  const [mensagem, setMensagem] = useState('')

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setErro('')
    setMensagem('')

    if (!email.trim() || !email.includes('@')) {
      setErro('Informe o e-mail cadastrado na sua conta.')
      return
    }

    setEnviando(true)
    try {
      const resposta = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      })
      const dados = (await resposta.json()) as { message?: string; error?: string }

      if (!resposta.ok) {
        setErro(dados.error || 'Não foi possível enviar o link.')
        return
      }

      setMensagem(
        dados.message ||
          'Se o e-mail estiver cadastrado, enviamos o link de recuperação.'
      )
    } catch {
      setErro('Erro de conexão ao solicitar recuperação de senha.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <>
      <Head>
        <title>Recuperar senha — RifaTudo</title>
      </Head>

      <main className={style.back}>
        <div className={style.form_wrapper}>
          <aside className={style.brandPanel}>
            <div className={style.brandTop}>
              <Image
                className={style.brandLogo}
                src="/images/RifaTudo.png"
                width={220}
                height={110}
                alt="RifaTudo — Rifas Online"
                priority
              />
            </div>

            <div className={style.brandCopy}>
              <h1>Recupere o acesso à sua conta com segurança</h1>
              <p>
                Enviaremos um link exclusivo para o seu e-mail com validade de 30 minutos
                para você definir uma nova senha.
              </p>
            </div>

            <ul className={style.brandList}>
              <li>
                <span className={style.checkBadge} aria-hidden="true">✓</span>
                Token criptográfico de uso único
              </li>
              <li>
                <span className={style.checkBadge} aria-hidden="true">✓</span>
                Suas rifas e cotas permanecem protegidas
              </li>
            </ul>
          </aside>

          <section className={style.formPanel}>
            <Link href="/login" className={style.backLink}>
              ← Voltar para o login
            </Link>

            <div className={style.formHeader}>
              <h2>Esqueceu sua senha?</h2>
              <p>Informe seu e-mail cadastrado para receber o link de redefinição.</p>
            </div>

            <form className={style.logForm} onSubmit={handleSubmit} noValidate>
              <div className={style.field}>
                <label htmlFor="forgot_email">E-mail cadastrado</label>
                <input
                  id="forgot_email"
                  className={style.input}
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ex.: fernando@email.com"
                  autoComplete="email"
                  disabled={enviando}
                />
              </div>

              {erro && (
                <p className={style.error} role="alert">
                  {erro}
                </p>
              )}

              {mensagem && (
                <p className={style.success} role="status">
                  {mensagem}
                </p>
              )}

              <button type="submit" className={style.submitBtn} disabled={enviando}>
                {enviando ? 'Enviando link...' : 'Enviar link de recuperação'}
              </button>
            </form>

            <p className={style.register}>
              Lembrou a senha? <Link href="/login">Fazer login</Link>
            </p>
          </section>
        </div>
      </main>
    </>
  )
}
