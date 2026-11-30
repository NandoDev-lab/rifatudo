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
 * Página de cadastro de novos organizadores no RifaTudo.
 * Cria a conta no PostgreSQL via POST /api/auth/register e inicia a sessão automaticamente.
 */
export default function RegisterPage() {
  const router = useRouter()
  const [nome, setNome] = useState('')
  const [email, setEmail] = useState('')
  const [telefone, setTelefone] = useState('')
  const [senha, setSenha] = useState('')
  const [confirmarSenha, setConfirmarSenha] = useState('')
  const [carregando, setCarregando] = useState(false)
  const [erro, setErro] = useState('')

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setErro('')

    if (nome.trim().length < 2) {
      setErro('Informe seu nome completo.')
      return
    }

    if (!email.trim()) {
      setErro('Informe um endereço de e-mail válido.')
      return
    }

    if (senha.length < 6) {
      setErro('A senha precisa ter pelo menos 6 caracteres.')
      return
    }

    if (senha !== confirmarSenha) {
      setErro('A confirmação de senha não confere.')
      return
    }

    setCarregando(true)
    try {
      // 1. Persiste a nova conta na API de cadastro
      const resposta = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: nome.trim(),
          email: email.trim(),
          phone: telefone.trim(),
          password: senha,
        }),
      })

      const dados = (await resposta.json()) as { error?: string }

      if (!resposta.ok) {
        setErro(dados.error || 'Não foi possível concluir seu cadastro.')
        return
      }

      // 2. Autentica o usuário recém-cadastrado automaticamente
      const login = await signIn('credentials', {
        redirect: false,
        email: email.trim(),
        password: senha,
      })

      if (login?.error) {
        await router.push('/login')
        return
      }

      await router.push('/dashboard')
    } catch {
      setErro('Erro de conexão ao criar conta. Tente novamente.')
    } finally {
      setCarregando(false)
    }
  }

  return (
    <>
      <Head>
        <title>Criar conta — RifaTudo</title>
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
              <h1>Comece sua primeira rifa virtual em poucos minutos</h1>
              <p>
                Crie sua conta gratuita de organizador para personalizar temas,
                configurar Pix manual ou automático e rodar o sorteador animado.
              </p>
            </div>

            <ul className={style.brandList}>
              <li>
                <span className={style.checkBadge} aria-hidden="true">✓</span>
                Cadastro rápido e sem burocracia
              </li>
              <li>
                <span className={style.checkBadge} aria-hidden="true">✓</span>
                Controle total sobre cotas e comprovantes
              </li>
              <li>
                <span className={style.checkBadge} aria-hidden="true">✓</span>
                Link exclusivo pronto para compartilhar no WhatsApp
              </li>
            </ul>
          </aside>

          {/* Formulário de cadastro */}
          <section className={style.formPanel}>
            <Link href="/" className={style.backLink}>
              ← Voltar para o início
            </Link>

            <div className={style.formHeader}>
              <h2>Criar conta grátis</h2>
              <p>Preencha seus dados para acessar o painel de organizador.</p>
            </div>

            <form className={style.logForm} onSubmit={handleSubmit} noValidate>
              <div className={style.field}>
                <label htmlFor="reg_nome">Nome completo</label>
                <input
                  id="reg_nome"
                  className={style.input}
                  type="text"
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  placeholder="Ex.: Fernando Silva"
                  autoComplete="name"
                  disabled={carregando}
                />
              </div>

              <div className={style.field}>
                <label htmlFor="reg_email">E-mail</label>
                <input
                  id="reg_email"
                  className={style.input}
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ex.: fernando@email.com"
                  autoComplete="email"
                  disabled={carregando}
                />
              </div>

              <div className={style.field}>
                <label htmlFor="reg_telefone">WhatsApp / Telefone (opcional)</label>
                <input
                  id="reg_telefone"
                  className={style.input}
                  type="tel"
                  value={telefone}
                  onChange={(e) => setTelefone(e.target.value)}
                  placeholder="(11) 99999-9999"
                  autoComplete="tel"
                  disabled={carregando}
                />
              </div>

              <div className={style.field}>
                <label htmlFor="reg_senha">Senha (mínimo 6 caracteres)</label>
                <input
                  id="reg_senha"
                  className={style.input}
                  type="password"
                  value={senha}
                  onChange={(e) => setSenha(e.target.value)}
                  placeholder="Crie uma senha segura"
                  autoComplete="new-password"
                  disabled={carregando}
                />
              </div>

              <div className={style.field}>
                <label htmlFor="reg_confirmar">Confirmar senha</label>
                <input
                  id="reg_confirmar"
                  className={style.input}
                  type="password"
                  value={confirmarSenha}
                  onChange={(e) => setConfirmarSenha(e.target.value)}
                  placeholder="Repita a senha"
                  autoComplete="new-password"
                  disabled={carregando}
                />
              </div>

              {erro && (
                <p className={style.error} role="alert">
                  {erro}
                </p>
              )}

              <button type="submit" className={style.submitBtn} disabled={carregando}>
                {carregando ? 'Criando conta...' : 'Criar conta e entrar'}
              </button>
            </form>

            <p className={style.register}>
              Já possui uma conta? <Link href="/login">Fazer login</Link>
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
