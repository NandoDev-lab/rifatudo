import Head from 'next/head'
import Link from 'next/link'
import Navbar from '@/components/navbar'
import style from '@/styles/institutional.module.css'

/**
 * Página institucional comparando o modelo Gratuito + Expansão de 10 em 10 e o Plano Organizador Pro.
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
            <h1 className={style.heroTitle}>Rifas ilimitadas grátis até 10 cotas, com expansão até 100</h1>
            <p className={style.heroSubtitle}>
              Comece gratuitamente sem limite de campanhas e expanda suas cartelas de 10 em 10 cotas conforme a demanda — ou destrave até 100 cotas ilimitadas no Plano Pro.
            </p>
          </div>
        </section>

        <main className={style.container}>
          <section className={style.plansGrid}>
            <article className={style.planCard}>
              <h2>Gratuito + Expansão de 10 em 10</h2>
              <p>Crie quantas rifas quiser sem mensalidade e pague só se passar de 10 cotas.</p>
              <div className={style.planPrice}>
                R$ 0,00 <span>/ até 10 cotas</span>
              </div>
              <ul>
                <li>Rifas ilimitadas grátis com até 10 números ou nomes</li>
                <li>Expansão opcional de +10 cotas por R$ 5,00/bloco (máx. 100 números)</li>
                <li>Pix Manual (QR Code + comprovante) e Pix Automático</li>
                <li>E-mails automáticos e sorteador animado auditado</li>
              </ul>
              <Link href="/register" className={style.secondaryBtn}>
                Criar conta grátis
              </Link>
            </article>

            <article className={`${style.planCard} ${style.planFeatured}`}>
              <h2>Plano Organizador Pro</h2>
              <p>Para quem cria rifas maiores de até 100 cotas com frequência no mês.</p>
              <div className={style.planPrice}>
                R$ 49,90 <span>/ mês</span>
              </div>
              <ul>
                <li>Rifas simultâneas ilimitadas com até 100 cotas por cartela</li>
                <li>Expansão de +10 em +10 cotas liberada instantaneamente sem custo extra</li>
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
                <strong>Quantas rifas posso criar no plano gratuito?</strong> Quantas quiser! Cada
                cartela com até 10 cotas publica gratuitamente na hora.
              </li>
              <li>
                <strong>Como funciona o aumento de 10 em 10 cotas?</strong> Você pode criar direto
                com 20, 30... até 100 números ou começar com 10 grátis e clicar em &ldquo;+ Adicionar
                10 cotas&rdquo; no painel (R$ 5,00 por bloco de +10 ou grátis no Plano Pro), até o
                máximo de 100 números na cartela.
              </li>
              <li>
                <strong>O RifaTudo cobra comissão sobre as cotas vendidas?</strong> Não! Todo o
                valor arrecadado pelas cotas vai diretamente para a sua conta Pix.
              </li>
              <li>
                <strong>Os participantes precisam criar conta para comprar?</strong> Não! Qualquer
                pessoa pode selecionar uma ou mais cotas, informar nome, WhatsApp e e-mail no modal
                e pagar pelo Pix.
              </li>
            </ul>
          </section>
        </main>
      </div>
    </>
  )
}
