import Head from 'next/head'
import Link from 'next/link'
import Navbar from '@/components/navbar'
import style from '@/styles/institutional.module.css'

/**
 * Página institucional comparando as modalidades Preço Único e Plano Organizador Pro.
 */
export default function PlanosPage() {
  return (
    <>
      <Head>
        <title>Planos — RifaTudo</title>
      </Head>

      <div className={style.page}>
        <Navbar />

        <section className={style.hero}>
          <div className={style.heroInner}>
            <span className={style.eyebrow}>Planos Flexíveis</span>
            <h1 className={style.heroTitle}>Escolha o formato ideal para o seu volume de rifas</h1>
            <p className={style.heroSubtitle}>
              Comece criando seus rascunhos gratuitamente e escolha entre publicação avulsa ou assinatura mensal.
            </p>
          </div>
        </section>

        <main className={style.container}>
          <section className={style.plansGrid}>
            <article className={style.planCard}>
              <h2>Preço Único</h2>
              <p>Para quem quer realizar uma rifa pontual sem mensalidade.</p>
              <div className={style.planPrice}>
                R$ 19,90 <span>/ por rifa</span>
              </div>
              <ul>
                <li>Cartela de números ou nomes</li>
                <li>Pix Manual (QR Code + comprovante) e Pix Automático</li>
                <li>Vitrine pública ou link privado</li>
                <li>E-mails automáticos e sorteador animado auditado</li>
              </ul>
              <Link href="/register" className={style.secondaryBtn}>
                Começar com Preço Único
              </Link>
            </article>

            <article className={`${style.planCard} ${style.planFeatured}`}>
              <h2>Plano Organizador Pro</h2>
              <p>Para quem gerencia múltiplas campanhas no mês e busca escala.</p>
              <div className={style.planPrice}>
                R$ 49,90 <span>/ mês</span>
              </div>
              <ul>
                <li>Rifas simultâneas ilimitadas sem taxa por campanha</li>
                <li>Prioridade de exibição na Vitrine Pública (/rifas)</li>
                <li>Painel completo de aprovações, métricas e e-mails agendados</li>
                <li>Sorteador animado com certificado público permanente</li>
              </ul>
              <Link href="/register" className={style.ctaBtn}>
                Assinar Plano Pro
              </Link>
            </article>
          </section>

          <section className={style.card}>
            <h2>Perguntas frequentes</h2>
            <ul>
              <li>
                <strong>O RifaTudo cobra comissão sobre as cotas vendidas?</strong> Não! Todo o
                valor arrecadado pelas cotas vai diretamente para a sua conta Pix.
              </li>
              <li>
                <strong>Os participantes precisam criar conta para comprar?</strong> Não! Qualquer
                pessoa pode clicar no número/nome, informar nome, WhatsApp e e-mail no modal e
                pagar pelo Pix.
              </li>
              <li>
                <strong>Posso cancelar o plano mensal quando quiser?</strong> Sim, sem fidelidade
                ou multa de cancelamento.
              </li>
            </ul>
          </section>
        </main>
      </div>
    </>
  )
}
