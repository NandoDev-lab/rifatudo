import { useState } from 'react'
import style from '@/styles/rafflePublic.module.css'

export type TipoCobrancaPlataforma =
  | 'SINGLE_RAFFLE'
  | 'EXPAND_TICKETS'
  | 'PRO_PLAN'

interface CobrancaGerada {
  id: string
  chargeType: TipoCobrancaPlataforma
  raffleId: string | null
  extraTickets: number
  amount: number
  qrCodePayload: string
  qrCodeImage: string
  isSimulated: boolean
}

export interface ResultadoConfirmacaoBilling {
  chargeType: TipoCobrancaPlataforma
  publishedRaffleSlug: string | null
  newTotalTickets: number | null
  planExpiresAt: string | null
}

interface PlatformBillingModalProps {
  mode?: 'PUBLISH' | 'EXPAND' | 'PRO_ONLY'
  raffleId?: string
  raffleTitle?: string
  totalTickets?: number
  extraTickets?: number
  singleChargeAmount?: number
  onClose: () => void
  onPaymentConfirmed: (resultado: ResultadoConfirmacaoBilling) => void
}

function formatarReal(valor: number): string {
  return valor.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  })
}

/**
 * Modal de checkout da plataforma RifaTudo:
 * - Publicação de cartelas acima de 10 cotas (R$ 5,00 a cada +10 cotas extras até 100);
 * - Expansão de +10 cotas em rifa já existente (R$ 5,00 por bloco de +10);
 * - Plano Organizador Pro (R$ 49,90 / 30 dias) liberando até 100 cotas em rifas ilimitadas.
 * Protegido contra fechamento acidental fora do modal (fecha somente pelos botões explícitos).
 */
export default function PlatformBillingModal({
  mode,
  raffleId,
  raffleTitle,
  totalTickets,
  extraTickets = 10,
  singleChargeAmount,
  onClose,
  onPaymentConfirmed,
}: PlatformBillingModalProps) {
  const modoAtual: 'PUBLISH' | 'EXPAND' | 'PRO_ONLY' =
    mode ?? (raffleId ? 'PUBLISH' : 'PRO_ONLY')

  const tipoAvulso: 'SINGLE_RAFFLE' | 'EXPAND_TICKETS' =
    modoAtual === 'EXPAND' ? 'EXPAND_TICKETS' : 'SINGLE_RAFFLE'

  const valorAvulso =
    singleChargeAmount != null
      ? singleChargeAmount
      : modoAtual === 'EXPAND'
      ? Math.ceil(extraTickets / 10) * 5
      : totalTickets && totalTickets > 10
      ? Math.ceil((totalTickets - 10) / 10) * 5
      : 5

  const [opcao, setOpcao] = useState<TipoCobrancaPlataforma>(
    modoAtual === 'PRO_ONLY' ? 'PRO_PLAN' : tipoAvulso
  )
  const [cobranca, setCobranca] = useState<CobrancaGerada | null>(null)
  const [gerando, setGerando] = useState(false)
  const [confirmando, setConfirmando] = useState(false)
  const [copiado, setCopiado] = useState(false)
  const [erro, setErro] = useState('')

  // Gera a cobrança Pix da plataforma (QR Code + BR Code)
  const handleGerarCobranca = async (tipo: TipoCobrancaPlataforma) => {
    setErro('')
    setGerando(true)
    setOpcao(tipo)

    try {
      const payloadBody: Record<string, unknown> = {
        chargeType: tipo,
      }
      if (raffleId) {
        payloadBody.raffleId = raffleId
      }
      if (
        tipo === 'EXPAND_TICKETS' ||
        (tipo === 'PRO_PLAN' && modoAtual === 'EXPAND')
      ) {
        payloadBody.extraTickets = extraTickets
      }

      const resposta = await fetch('/api/billing/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payloadBody),
      })
      const dados = (await resposta.json()) as {
        charge?: CobrancaGerada
        error?: string
      }

      if (!resposta.ok || !dados.charge) {
        setErro(dados.error || 'Não foi possível gerar a cobrança.')
        return
      }

      setCobranca(dados.charge)
    } catch {
      setErro('Erro de conexão ao gerar cobrança.')
    } finally {
      setGerando(false)
    }
  }

  // Botão simulador de efetivação de compra (libera publicação, adiciona cotas ou ativa Plano Pro)
  const handleSimularEfetivacao = async () => {
    if (!cobranca) return
    setErro('')
    setConfirmando(true)

    try {
      const resposta = await fetch('/api/billing/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chargeId: cobranca.id }),
      })

      const dados = (await resposta.json()) as {
        result?: ResultadoConfirmacaoBilling
        error?: string
      }

      if (!resposta.ok || !dados.result) {
        setErro(dados.error || 'Não foi possível efetivar o pagamento.')
        return
      }

      onPaymentConfirmed(dados.result)
    } catch {
      setErro('Erro de conexão ao efetivar o pagamento.')
    } finally {
      setConfirmando(false)
    }
  }

  const handleCopiarCodigo = async () => {
    if (!cobranca) return
    try {
      await navigator.clipboard.writeText(cobranca.qrCodePayload)
      setCopiado(true)
      setTimeout(() => setCopiado(false), 2000)
    } catch {
      // Clipboard indisponível
    }
  }

  const tituloModal =
    modoAtual === 'EXPAND'
      ? `Adicionar +${extraTickets} cotas${raffleTitle ? ` em "${raffleTitle}"` : ''}`
      : modoAtual === 'PUBLISH' && raffleTitle
      ? `Publicar "${raffleTitle}"`
      : 'Ativar Plano Organizador Pro'

  const rotuloCobrancaGerada =
    cobranca?.chargeType === 'PRO_PLAN'
      ? 'Plano Organizador Pro (30 dias)'
      : cobranca?.chargeType === 'EXPAND_TICKETS'
      ? `Expansão +${cobranca.extraTickets} cotas`
      : `Liberação de cartela (${totalTickets || ''} cotas)`

  return (
    <div
      className={style.modalBackdrop}
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-modal-billing"
    >
      <div className={style.modalCard}>
        <div className={style.modalHeader}>
          <div>
            <span className={style.modalEyebrow}>Checkout RifaTudo</span>
            <h3 id="titulo-modal-billing" className={style.modalTitle}>
              {tituloModal}
            </h3>
            <p className={style.modalSubtitle}>
              Rifas até 10 cotas são grátis para sempre. Escolha expansão avulsa ou Plano Pro para até 100 cotas.
            </p>
          </div>

          <button
            type="button"
            className={style.closeBtn}
            onClick={onClose}
            aria-label="Fechar checkout"
          >
            ✕
          </button>
        </div>

        <div className={style.modalBody}>
          {!cobranca ? (
            <>
              <div className={style.payTabs}>
                {modoAtual !== 'PRO_ONLY' && raffleId && (
                  <button
                    type="button"
                    className={`${style.payTab} ${
                      opcao === tipoAvulso ? style.payTabActive : ''
                    }`}
                    onClick={() => setOpcao(tipoAvulso)}
                  >
                    {modoAtual === 'EXPAND'
                      ? `+${extraTickets} cotas • ${formatarReal(valorAvulso)}`
                      : `Expansão (${totalTickets || 20} cotas) • ${formatarReal(valorAvulso)}`}
                  </button>
                )}

                <button
                  type="button"
                  className={`${style.payTab} ${
                    opcao === 'PRO_PLAN' ? style.payTabActive : ''
                  }`}
                  onClick={() => setOpcao('PRO_PLAN')}
                  style={
                    modoAtual === 'PRO_ONLY' || !raffleId
                      ? { gridColumn: '1 / -1' }
                      : undefined
                  }
                >
                  Plano Pro • R$ 49,90/mês
                </button>
              </div>

              <div className={style.ruleNotice}>
                {opcao === 'EXPAND_TICKETS' ? (
                  <>
                    <strong>Expansão +{extraTickets} cotas ({formatarReal(valorAvulso)}):</strong>{' '}
                    adiciona imediatamente +{extraTickets} novos números à cartela (R$ 5,00 por bloco de 10, até o máximo de 100 números), sem comissão sobre suas vendas.
                  </>
                ) : opcao === 'SINGLE_RAFFLE' ? (
                  <>
                    <strong>Expansão avulsa ({formatarReal(valorAvulso)}):</strong>{' '}
                    suas primeiras 10 cotas são grátis e você paga R$ 5,00 a cada +10 cotas adicionais nesta cartela ({totalTickets || 20} cotas no total), com 0% de comissão sobre as vendas.
                  </>
                ) : (
                  <>
                    <strong>Plano Organizador Pro (R$ 49,90 / 30 dias):</strong> crie e publique
                    quantas rifas quiser com até 100 cotas por cartela e adicione +10 cotas na hora sem pagar taxa por bloco
                    {modoAtual === 'EXPAND'
                      ? ` (já adiciona +${extraTickets} cotas agora!)`
                      : raffleId
                      ? ' (já publica esta rifa agora!)'
                      : ''}
                    .
                  </>
                )}
              </div>

              {erro && (
                <p className={style.modalError} role="alert">
                  {erro}
                </p>
              )}

              <div className={style.modalActions}>
                <button
                  type="button"
                  className={style.modalSecondaryBtn}
                  onClick={onClose}
                  disabled={gerando}
                >
                  {modoAtual === 'PUBLISH' ? 'Deixar em rascunho' : 'Cancelar'}
                </button>
                <button
                  type="button"
                  className={style.modalPrimaryBtn}
                  disabled={gerando}
                  onClick={() => handleGerarCobranca(opcao)}
                >
                  {gerando
                    ? 'Gerando Pix...'
                    : `Gerar Pix (${
                        opcao === 'PRO_PLAN' ? 'R$ 49,90' : formatarReal(valorAvulso)
                      })`}
                </button>
              </div>
            </>
          ) : (
            <>
              <div className={style.brcodeBox}>
                <span>
                  {rotuloCobrancaGerada} • {formatarReal(cobranca.amount)}
                </span>

                <div className={style.qrBox}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={cobranca.qrCodeImage}
                    alt="QR Code Pix Checkout RifaTudo"
                    className={style.qrImage}
                  />
                  <span className={style.qrCaption}>
                    Escaneie o QR Code ou use o botão simulador abaixo em ambiente local
                  </span>
                </div>

                <div className={style.brcodeText}>{cobranca.qrCodePayload}</div>

                <div className={style.brcodeActions}>
                  <button
                    type="button"
                    className={style.copyPixBtn}
                    onClick={handleCopiarCodigo}
                  >
                    {copiado ? 'Copiado!' : 'Copiar Pix Copia-e-Cola'}
                  </button>

                  {cobranca.isSimulated && (
                    <button
                      type="button"
                      className={style.simPayBtn}
                      disabled={confirmando}
                      onClick={handleSimularEfetivacao}
                    >
                      {confirmando
                        ? 'Efetivando compra...'
                        : 'Simular efetivação da compra (Local)'}
                    </button>
                  )}
                </div>
              </div>

              {erro && (
                <p className={style.modalError} role="alert">
                  {erro}
                </p>
              )}

              <div className={style.modalActions}>
                <button
                  type="button"
                  className={style.modalSecondaryBtn}
                  onClick={() => setCobranca(null)}
                  disabled={confirmando}
                >
                  Voltar
                </button>
                <button
                  type="button"
                  className={style.modalSecondaryBtn}
                  onClick={onClose}
                  disabled={confirmando}
                >
                  Fechar
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
