import { useState } from 'react'
import Head from 'next/head'
import Link from 'next/link'
import Navbar from '@/components/navbar'
import style from '@/styles/institutional.module.css'

const TAXA_UNICA = 19.9

function formatarReal(valor: number): string {
  return valor.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  })
}

/**
 * Página institucional da modalidade Preço Único por rifa,
 * incluindo calculadora interativa de arrecadação estimada.
 */
export default function PrecoUnicoPage() {
  const [quantidadeCotas, setQuantidadeCotas] = useState(100)
  const [valorCota, setValorCota] = useState(15)

  const arrecadacaoBruta = Math.max(0, quantidadeCotas * valorCota)
  const liquidoEstimado = Math.max(0, arrecadacaoBruta - TAXA_UNICA)

  return (
    <>
      <Head>
        <title>Preço Único — RifaTudo</title>
      </Head>

      <div className={style.page}>
        <Navbar />

        <section className={style.hero}>
          <div className={style.heroInner}>
            <span className={style.eyebrow}>Sem comissão sobre arrecadação</span>
            <h1 className={style.heroTitle}>Preço único de R$ 19,90 por rifa publicada</h1>
            <p className={style.heroSubtitle}>
              Você fica com 100% do valor arrecadado nas suas cotas. Pague apenas uma taxa fixa
              simbólica por campanha publicada — ideal para ações pontuais e chá-rifas.
            </p>
          </div>
        </section>

        <main className={style.container}>
          <section className={style.card}>
            <h2>Simule sua arrecadação</h2>
            <div className={style.calcGrid}>
              <div className={style.calcInputs}>
                <div className={style.field}>
                  <label htmlFor="calc_qtd">Quantidade de cotas da cartela</label>
                  <input
                    id="calc_qtd"
                    type="number"
                    min={10}
                    max={10000}
                    className={style.input}
                    value={quantidadeCotas}
                    onChange={(e) => setQuantidadeCotas(Number(e.target.value) || 0)}
                  />
                </div>

                <div className={style.field}>
                  <label htmlFor="calc_valor">Valor de cada cota (R$)</label>
                  <input
                    id="calc_valor"
                    type="number"
                    min={1}
                    step={1}
                    className={style.input}
                    value={valorCota}
                    onChange={(e) => setValorCota(Number(e.target.value) || 0)}
                  />
                </div>
              </div>

              <div className={style.calcResult}>
                <span>Arrecadação líquida estimada</span>
                <strong>{formatarReal(liquidoEstimado)}</strong>
                <div className={style.calcLine}>
                  <span>Total bruto ({quantidadeCotas} cotas)</span>
                  <span>{formatarReal(arrecadacaoBruta)}</span>
                </div>
                <div className={style.calcLine}>
                  <span>Taxa única RifaTudo (0% comissão)</span>
                  <span>{formatarReal(TAXA_UNICA)}</span>
                </div>
              </div>
            </div>
          </section>

          <section className={style.card}>
            <h2>Tudo incluído no Preço Único</h2>
            <ul>
              <li>Cartela de números ou cartela de nomes personalizada com temas prontos.</li>
              <li>Escolha entre visibilidade pública na vitrine ou link privado exclusivo.</li>
              <li>Pagamentos via Pix Automático e/ou Pix Manual com QR Code da sua chave.</li>
              <li>E-mail automático de confirmação da cota e lembrete na data do sorteio.</li>
              <li>Sorteador automático animado com certificado de auditoria SHA-256.</li>
            </ul>
            <div style={{ marginTop: '1.5rem' }}>
              <Link href="/register" className={style.ctaBtn}>
                Criar minha rifa agora
              </Link>
            </div>
          </section>
        </main>
      </div>
    </>
  )
}
