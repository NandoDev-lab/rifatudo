import Head from 'next/head'
import Link from 'next/link'
import Navbar from '@/components/navbar'
import style from '@/styles/institutional.module.css'

/**
 * Página de Termos de Uso, Privacidade e Regras de Transparência da plataforma RifaTudo.
 */
export default function TermosPage() {
  return (
    <>
      <Head>
        <title>Termos de Uso e Privacidade — RifaTudo</title>
      </Head>

      <div className={style.page}>
        <Navbar />

        <section className={style.hero}>
          <div className={style.heroInner}>
            <span className={style.eyebrow}>Transparência & Segurança</span>
            <h1 className={style.heroTitle}>Termos de Uso e Política de Privacidade</h1>
            <p className={style.heroSubtitle}>
              Regras claras sobre funcionamento da pré-compra, pagamentos via Pix, auditoria dos sorteios e proteção de dados.
            </p>
          </div>
        </section>

        <main className={style.container}>
          <section className={style.card}>
            <h2>1. Regra de Pré-compra e Confirmação de Cotas</h2>
            <p>
              Ao selecionar um número ou nome disponível, a cota entra em estado de{' '}
              <strong>pré-compra por 5 minutos</strong>. Durante esse período, outros participantes
              também podem registrar pré-compra na mesma cota, sendo confirmado definitivamente o
              comprador que tiver o pagamento aprovado primeiro. Caso o pagamento não seja realizado
              em até 5 minutos, a pré-compra expira automaticamente e a cota retorna ao estado
              inicial.
            </p>
          </section>

          <section className={style.card}>
            <h2>2. Responsabilidade sobre Prêmios e Pagamentos</h2>
            <p>
              O RifaTudo fornece a infraestrutura tecnológica para organização, divulgação e sorteio
              auditado das campanhas. Cada organizador é inteiramente responsável pela veracidade das
              informações da rifa, conferência de comprovantes no modo Pix Manual, cumprimento da
              legislação vigente aplicável à sua ação e entrega do prêmio ao ganhador sorteado.
            </p>
          </section>

          <section className={style.card}>
            <h2>3. Lisura e Auditoria do Sorteador Automático</h2>
            <p>
              Todo sorteio realizado pela plataforma executa a escolha aleatória exclusivamente no
              servidor usando gerador criptográfico seguro (<code>crypto.randomInt</code>) apenas
              entre as cotas efetivamente confirmadas como <strong>Pagas</strong>, gerando um
              certificado público imutável com assinatura <strong>SHA-256</strong>.
            </p>
          </section>

          <section className={style.card}>
            <h2>4. Privacidade e Comunicações por E-mail</h2>
            <p>
              Na página pública da rifa, exibimos apenas o primeiro nome e inicial do sobrenome dos
              compradores confirmados. O telefone/WhatsApp e o e-mail ficam restritos ao organizador
              para contato sobre o prêmio e ao envio automático dos comprovantes da cota, lembrete na
              data prevista do sorteio e resultado oficial.
            </p>
            <div style={{ marginTop: '1.5rem' }}>
              <Link href="/rifas" className={style.ctaBtn}>
                Explorar vitrine de rifas
              </Link>
            </div>
          </section>
        </main>
      </div>
    </>
  )
}
