import Link from 'next/link'
import style from '@/styles/main.module.css'

// Cotas demonstrativas para a prévia visual da cartela na seção Hero
const COTAS_EXEMPLO: Array<{ numero: string; status: 'paid' | 'reserved' | 'available' }> = [
  { numero: '01', status: 'paid' },
  { numero: '02', status: 'paid' },
  { numero: '03', status: 'available' },
  { numero: '04', status: 'paid' },
  { numero: '05', status: 'reserved' },
  { numero: '06', status: 'paid' },
  { numero: '07', status: 'available' },
  { numero: '08', status: 'paid' },
  { numero: '09', status: 'paid' },
  { numero: '10', status: 'reserved' },
  { numero: '11', status: 'available' },
  { numero: '12', status: 'paid' },
]

/**
 * Conteúdo principal da Landing Page do RifaTudo.
 * Apresenta a proposta da plataforma, prévia visual interativa,
 * recursos, passo a passo, modalidades de preço e rodapé.
 */
export default function Main() {
  return (
    <div className={style.page}>
      {/* Seção Hero com proposta de valor e prévia de rifa */}
      <section className={style.heroSection}>
        <div className={style.heroContainer}>
          <div>
            <span className={style.eyebrow}>
              <span className={style.eyebrowDot} aria-hidden="true" />
              Plataforma completa de rifas e sorteios virtuais
            </span>

            <h1 className={style.heroTitle}>
              Crie sua rifa virtual e{' '}
              <span className={style.heroHighlight}>arrecade muito mais</span>
            </h1>

            <p className={style.heroSubtitle}>
              Monte uma página personalizada para rifas da sorte, solidárias,
              chá-rifas, formaturas, casamentos e aniversários — com cartelas de
              números ou nomes, Pix manual ou automático e sorteador animado.
            </p>

            <div className={style.heroActions}>
              <Link href="/register" className={style.primaryBtn}>
                Começar minha rifa
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M5 12h14" />
                  <path d="m12 5 7 7-7 7" />
                </svg>
              </Link>

              <Link href="/rifas" className={style.secondaryBtn}>
                Explorar vitrine de rifas
              </Link>
            </div>

            <ul className={style.trustList}>
              <li>
                <svg className={style.trustIcon} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
                Cartela de Números ou Nomes
              </li>
              <li>
                <svg className={style.trustIcon} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
                Pix Manual e Automático
              </li>
              <li>
                <svg className={style.trustIcon} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
                Sorteador Animado
              </li>
            </ul>
          </div>

          {/* Prévia ilustrativa de como fica uma página de rifa publicada */}
          <div className={style.previewWrapper} aria-label="Prévia ilustrativa de uma rifa na plataforma">
            <div className={style.previewCard}>
              <div className={style.previewBanner}>
                <div>
                  <span className={style.previewBadge}>Chá Rifa • Pública</span>
                  <h2 className={style.previewTitle}>Chá Rifa Solidário 2026</h2>
                  <p className={style.previewPrize}>Prêmio: R$ 1.500,00 no Pix</p>
                </div>
                <div className={style.previewPriceTag}>
                  <span>Por cota</span>
                  <strong>R$ 15,00</strong>
                </div>
              </div>

              <div className={style.previewBody}>
                <div className={style.progressHeader}>
                  <span>Progresso da cartela</span>
                  <span>74% vendidos</span>
                </div>
                <div className={style.progressTrack}>
                  <div className={style.progressFill} />
                </div>

                <div className={style.miniLegend}>
                  <span>
                    <i className={style.dotAvailable} /> Disponível
                  </span>
                  <span>
                    <i className={style.dotReserved} /> Reservado
                  </span>
                  <span>
                    <i className={style.dotPaid} /> Pago
                  </span>
                </div>

                <div className={style.ticketGrid}>
                  {COTAS_EXEMPLO.map((cota) => {
                    const classeStatus =
                      cota.status === 'paid'
                        ? style.ticketPaid
                        : cota.status === 'reserved'
                        ? style.ticketReserved
                        : style.ticketAvailable

                    return (
                      <div key={cota.numero} className={`${style.ticket} ${classeStatus}`}>
                        {cota.numero}
                      </div>
                    )
                  })}
                </div>

                <div className={style.previewFooter}>
                  <span>Sorteio na plataforma</span>
                  <span className={style.livePill}>Sorteador animado</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Seção de Recursos Principais */}
      <section className={style.section} id="recursos">
        <div className={style.sectionHeader}>
          <span className={style.sectionTag}>Recursos</span>
          <h2 className={style.sectionTitle}>Tudo o que você precisa para sua rifa decolar</h2>
          <p className={style.sectionSubtitle}>
            Ferramentas pensadas para dar praticidade ao organizador e confiança total para quem participa.
          </p>
        </div>

        <div className={style.featuresGrid}>
          <article className={style.featureCard}>
            <div className={style.featureIconBox} aria-hidden="true">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="3" width="7" height="7" rx="1" />
                <rect x="14" y="3" width="7" height="7" rx="1" />
                <rect x="14" y="14" width="7" height="7" rx="1" />
                <rect x="3" y="14" width="7" height="7" rx="1" />
              </svg>
            </div>
            <h3>Números ou Nomes</h3>
            <p>
              Escolha entre cartela numérica tradicional ou cartela de nomes, perfeita para chá-rifas e eventos.
            </p>
          </article>

          <article className={style.featureCard}>
            <div className={style.featureIconBox} aria-hidden="true">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z" />
              </svg>
            </div>
            <h3>Pix Manual ou Automático</h3>
            <p>
              Receba com baixa automática via gateway Pix ou valide comprovantes manualmente no seu painel.
            </p>
          </article>

          <article className={style.featureCard}>
            <div className={style.featureIconBox} aria-hidden="true">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
                <circle cx="12" cy="12" r="3" />
              </svg>
            </div>
            <h3>Pública ou Privada</h3>
            <p>
              Você decide na criação: divulgue na vitrine da plataforma ou compartilhe apenas por link exclusivo.
            </p>
          </article>

          <article className={style.featureCard}>
            <div className={style.featureIconBox} aria-hidden="true">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
                <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
                <path d="M4 22h16" />
                <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
                <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
                <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
              </svg>
            </div>
            <h3>Sorteador Animado</h3>
            <p>
              Sorteio auditável realizado no servidor com revelação animada para compartilhar com todos os participantes.
            </p>
          </article>
        </div>
      </section>

      {/* Seção Como Funciona */}
      <div className={style.stepsBand} id="como-funciona">
        <section className={style.section}>
          <div className={style.sectionHeader}>
            <span className={style.sectionTag}>Passo a passo</span>
            <h2 className={style.sectionTitle}>Do rascunho ao sorteio em 3 passos simples</h2>
          </div>

          <div className={style.stepsGrid}>
            <div className={style.stepCard}>
              <div className={style.stepNumber}>1</div>
              <h3>Personalize sua rifa</h3>
              <p>
                Defina tema de fundo, tipo de cartela, prêmio em dinheiro ou foto do objeto, regras e privacidade.
              </p>
            </div>

            <div className={style.stepCard}>
              <div className={style.stepNumber}>2</div>
              <h3>Compartilhe e arrecade</h3>
              <p>
                Envie o link no WhatsApp ou publique na vitrine. As reservas e confirmações de Pix ficam organizadas em tempo real.
              </p>
            </div>

            <div className={style.stepCard}>
              <div className={style.stepNumber}>3</div>
              <h3>Rode o sorteador animado</h3>
              <p>
                No dia do sorteio, acione o sorteador oficial da plataforma e exiba o ganhador com transparência.
              </p>
            </div>
          </div>
        </section>
      </div>

      {/* Seção Preço Único e Planos */}
      <section className={style.section} id="preco-unico">
        <div className={style.sectionHeader} id="planos">
          <span className={style.sectionTag}>Transparência</span>
          <h2 className={style.sectionTitle}>Escolha entre Preço Único ou Plano Organizador</h2>
          <p className={style.sectionSubtitle}>
            Sem surpresas nem comissões escondidas sobre o valor que você arrecadar.
          </p>
        </div>

        <div className={style.pricingGrid}>
          <div className={style.pricingCard}>
            <h3>Gratuito + Expansão</h3>
            <p className={style.pricingDesc}>
              Rifas ilimitadas grátis até 10 cotas. Aumente de 10 em 10 até 100 números quando precisar.
            </p>
            <div className={style.pricingValue}>
              <strong>R$ 0,00</strong>
              <span>/ até 10 cotas (+R$ 5 por +10)</span>
            </div>
            <ul className={style.pricingList}>
              <li>✓ Rifas ilimitadas grátis com até 10 cotas</li>
              <li>✓ Expansão de 10 em 10 até 100 números</li>
              <li>✓ Pix manual ou automático sem comissão</li>
              <li>✓ Sorteador automático animado</li>
            </ul>
            <Link href="/register" className={style.secondaryBtn}>
              Criar rifa grátis
            </Link>
          </div>

          <div className={`${style.pricingCard} ${style.pricingFeatured}`}>
            <span className={style.featuredBadge}>Mais vantajoso</span>
            <h3>Plano Organizador Pro</h3>
            <p className={style.pricingDesc}>
              Para quem realiza campanhas recorrentes de até 100 cotas sem pagar por expansões.
            </p>
            <div className={style.pricingValue}>
              <strong>R$ 49,90</strong>
              <span>/ mês</span>
            </div>
            <ul className={style.pricingList}>
              <li>✓ Rifas ilimitadas com até 100 cotas cada</li>
              <li>✓ Expansão +10 cotas instantânea sem custo extra</li>
              <li>✓ Baixa automática via Pix com relatórios</li>
              <li>✓ Sorteador animado com certificado público</li>
            </ul>
            <Link href="/register" className={style.primaryBtn}>
              Começar no plano Pro
            </Link>
          </div>
        </div>
      </section>

      {/* Rodapé com Termos */}
      <footer className={style.footer} id="termos">
        <div className={style.footerContainer}>
          <div>
            <div className={style.footerBrand}>
              Rifa<span>Tudo</span>
            </div>
            <p className={style.footerText}>
              Plataforma de rifas e sorteios virtuais. Todos os direitos reservados.
            </p>
          </div>

          <div className={style.footerLinks}>
            <Link href="/">Início</Link>
            <Link href="/rifas">Vitrine de Rifas</Link>
            <Link href="/preco-unico">Preço único</Link>
            <Link href="/planos">Planos</Link>
            <Link href="/termos">Termos</Link>
            <Link href="/login">Acessar painel</Link>
          </div>
        </div>
      </footer>
    </div>
  )
}
