import { FormEvent, useState } from 'react'
import Head from 'next/head'
import Link from 'next/link'
import Image from 'next/image'
import { useRouter } from 'next/router'
import style from '@/styles/login.module.css'

/**
 * Página de definição de nova senha (/reset-password?token=...).
 * Valida o token recebido por e-mail e atualiza a senha no PostgreSQL.
 */
export default function ResetPasswordPage() {
  const router = useRouter()
  const rawToken = router.query.token
  const token = Array.isArray(rawToken) ? rawToken[0] : rawToken || ''

  const [senha, setSenha] = useState('')
  const [confirmar, setConfirmar] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState('')
  const [sucesso, setSucesso] = useState('')

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setErro('')
    setSucesso('')

    if (!token) {
      setErro('Token de redefinição ausente. Abra o link enviado no seu e-mail.')
      return
    }

    if (senha.length < 6) {
      setErro('A nova senha precisa ter pelo menos 6 caracteres.')
      return
    }

    if (senha !== confirmar) {
      setErro('A confirmação da nova senha não confere.')
      return
    }

    setEnviando(true)
    try {
      const resposta = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password: senha }),
      })
      const dados = (await resposta.json()) as { message?: string; error?: string }

      if (!resposta.ok) {
        setErro(dados.error || 'Não foi possível redefinir a senha.')
        return
      }

      setSucesso(dados.message || 'Senha redefinida com sucesso!')
      setTimeout(() => {
        void router.push('/login')
      }, 1800)
    } catch {
      setErro('Erro de conexão ao redefinir senha.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <>
      <Head>
        <title>Criar nova senha — RifaTudo</title>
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
              <h1>Defina sua nova senha</h1>
              <p>
                Escolha uma senha forte com pelo menos 6 caracteres para voltar a gerenciar
                suas rifas no RifaTudo.
              </p>
            </div>
          </aside>

          <section className={style.formPanel}>
            <Link href="/login" className={style.backLink}>
              ← Voltar para o login
            </Link>

            <div className={style.formHeader}>
              <h2>Nova senha</h2>
              <p>Preencha abaixo a nova senha da sua conta.</p>
            </div>

            <form className={style.logForm} onSubmit={handleSubmit} noValidate>
              <div className={style.field}>
                <label htmlFor="nova_senha">Nova senha (mínimo 6 caracteres)</label>
                <input
                  id="nova_senha"
                  className={style.input}
                  type="password"
                  value={senha}
                  onChange={(e) => setSenha(e.target.value)}
                  placeholder="Digite a nova senha"
                  autoComplete="new-password"
                  disabled={enviando || Boolean(sucesso)}
                />
              </div>

              <div className={style.field}>
                <label htmlFor="confirma_nova_senha">Confirmar nova senha</label>
                <input
                  id="confirma_nova_senha"
                  className={style.input}
                  type="password"
                  value={confirmar}
                  onChange={(e) => setConfirmar(e.target.value)}
                  placeholder="Repita a nova senha"
                  autoComplete="new-password"
                  disabled={enviando || Boolean(sucesso)}
                />
              </div>

              {erro && (
                <p className={style.error} role="alert">
                  {erro}
                </p>
              )}

              {sucesso && (
                <p className={style.success} role="status">
                  {sucesso} Redirecionando para o login...
                </p>
              )}

              <button
                type="submit"
                className={style.submitBtn}
                disabled={enviando || Boolean(sucesso)}
              >
                {enviando ? 'Salvando nova senha...' : 'Salvar nova senha'}
              </button>
            </form>
          </section>
        </div>
      </main>
    </>
  )
}
