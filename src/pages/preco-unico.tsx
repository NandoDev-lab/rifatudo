import { useState } from 'react'
import Head from 'next/head'
import Link from 'next/link'
import Navbar from '@/components/navbar'
import style from '@/styles/institutional.module.css'

const OPCOES_COTAS = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100]
const VALOR_BLOCO_10 = 5.0

function formatarReal(valor: number): string {
  return valor.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  })
}

/**
 * Página institucional da modalidade gratuita + expansão de 10 em 10 cotas (máximo 100),
 * incluindo calculadora interativa de arrecadação líquida estimada.
 */
export default function PrecoUnicoPage() {
  const [quantidadeCotas, setQuantidadeCotas] = useState(10)
  const [valorCota, setValorCota] = useState(15)

  const taxaExpansao =
    quantidadeCotas <= 10 ? 0 : ((quantidadeCotas - 10) / 10) * VALOR_BLOCO_10
  const arrecadacaoBruta = Math.max(0, quantidadeCotas * valorCota)
  const liquidoEstimado = Math.max(0, arrecadacaoBruta - taxaExpansao)

  return (
    <>
      <Head>
        <title>Preços por Cota — RifaTudo</title>
      </Head>

      <div className={style.page}>
        <Navbar />

        <section className={style.hero}>
          <div className={style.heroInner}>
            <span className={style.eyebrow}>Sem comissão sobre arrecadação</span>
            <h1 className={style.heroTitle}>
              Grátis até 10 cotas • Expanda de 10 em 10 até 100 números
            </h1>
            <p className={style.heroSubtitle}>
              Crie quantas rifas quiser gratuitamente com até 10 cotas na cartela. Precisou de mais
              espaço? Adicione blocos de +10 cotas por apenas R$ 5,00 cada (até o limite máximo de
              100 números por cartela) — com 0% de comissão sobre suas vendas.
            </p>
          </div>
        </section>

        <main className={style.container}>
          <section className={style.card}>
            <h2>Simule sua arrecadação</h2>
            <div className={style.calcGrid}>
              <div className={style.calcInputs}>
                <div className={style.field}>
                  <label htmlFor="calc_qtd">Quantidade de cotas da cartela (10 em 10, máx. 100)</label>
                  <select
                    id="calc_qtd"
                    className={style.input}
                    value={quantidadeCotas}
                    onChange={(e) => setQuantidadeCotas(Number(e.target.value) || 10)}
                  >
                    {OPCOES_COTAS.map((qtd) => (
                      <option key={qtd} value={qtd}>
                        {qtd === 10
                          ? '10 cotas (Grátis)'
                          : `${qtd} cotas (+R$ ${(((qtd - 10) / 10) * VALOR_BLOCO_10)
                              .toFixed(2)
                              .replace('.', ',')})`}
                      </option>
                    ))}
                  </select>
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
                  <span>Taxa RifaTudo (0% comissão)</span>
                  <span>
                    {taxaExpansao === 0 ? 'Grátis (R$ 0,00)' : formatarReal(taxaExpansao)}
                  </span>
                </div>
              </div>
            </div>
          </section>

          <section className={style.card}>
            <h2>Tudo incluído desde as 10 cotas gratuitas</h2>
            <ul>
              <li>Rifas ilimitadas por criador com até 10 cotas grátis por cartela.</li>
              <li>Aumento progressivo de 10 em 10 cotas no painel ou na criação, até o limite máximo de 100 números.</li>
              <li>Cartela de números ou cartela de nomes personalizada com temas prontos.</li>
              <li>Pagamentos via Pix Automático e/ou Pix Manual com QR Code da sua chave.</li>
              <li>E-mail automático de confirmação da cota e lembrete na data do sorteio.</li>
              <li>Sorteador automático animado com certificado de auditoria SHA-256.</li>
            </ul>
            <div style={{ marginTop: '1.5rem' }}>
              <Link href="/register" className={style.ctaBtn}>
                Criar minha rifa grátis agora
              </Link>
            </div>
          </section>
        </main>
      </div>
    </>
  )
}
