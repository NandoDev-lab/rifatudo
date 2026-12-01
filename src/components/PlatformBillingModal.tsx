import { useState } from 'react'
import style from '@/styles/rafflePublic.module.css'

interface CobrancaGerada {
  id: string
  chargeType: 'SINGLE_RAFFLE' | 'PRO_PLAN'
  raffleId: string | null
  amount: number
  qrCodePayload: string
  qrCodeImage: string
  isSimulated: boolean
}

interface PlatformBillingModalProps {
  raffleId?: string
  raffleTitle?: string
  onClose: () => void
  onPaymentConfirmed: (resultado: {
    chargeType: 'SINGLE_RAFFLE' | 'PRO_PLAN'
    publishedRaffleSlug: string | null
    planExpiresAt: string | null
  }) => void
}

function formatarReal(valor: number): string {
  return valor.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  })
}

/**
 * Modal de checkout da plataforma RifaTudo (Preço Único R$ 19,90 ou Plano Pro R$ 49,90/mês).
 * Gera QR Code Pix + BR Code e disponibiliza botão simulador de efetivação de compra em modo local.
 * Protegido contra fechamento acidental fora do modal (fecha somente pelos botões explícitos).
 */
export default function PlatformBillingModal({
  raffleId,
  raffleTitle,
  onClose,
  onPaymentConfirmed,
}: PlatformBillingModalProps) {
  const [opcao, setOpcao] = useState<'SINGLE_RAFFLE' | 'PRO_PLAN'>(
    raffleId ? 'SINGLE_RAFFLE' : 'PRO_PLAN'
  )
  const [cobranca, setCobranca] = useState<CobrancaGerada | null>(null)
  const [gerando, setGerando] = useState(false)
  const [confirmando, setConfirmando] = useState(false)
  const [copiado, setCopiado] = useState(false)
  const [erro, setErro] = useState('')

  // Gera a cobrança Pix da plataforma (QR Code + BR Code)
  const handleGerarCobranca = async (tipo: 'SINGLE_RAFFLE' | 'PRO_PLAN') => {
    setErro('')
    setGerando(true)
    setOpcao(tipo)

    try {
      const resposta = await fetch('/api/billing/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chargeType: tipo,
          ...(raffleId ? { raffleId } : {}),
        }),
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

  // Botão simulador de efetivação de compra (libera publicação ou ativa Plano Pro)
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
        result?: {
          chargeType: 'SINGLE_RAFFLE' | 'PRO_PLAN'
          publishedRaffleSlug: string | null
          planExpiresAt: string | null
        }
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
              {raffleTitle
                ? `Publicar "${raffleTitle}"`
                : 'Ativar Plano Organizador Pro'}
            </h3>
            <p className={style.modalSubtitle}>
              Escolha a modalidade e efetive o pagamento para liberar imediatamente.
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
                {raffleId && (
                  <button
                    type="button"
                    className={`${style.payTab} ${
                      opcao === 'SINGLE_RAFFLE' ? style.payTabActive : ''
                    }`}
                    onClick={() => setOpcao('SINGLE_RAFFLE')}
                  >
                    Preço Único • R$ 19,90
                  </button>
                )}

                <button
                  type="button"
                  className={`${style.payTab} ${
                    opcao === 'PRO_PLAN' ? style.payTabActive : ''
                  }`}
                  onClick={() => setOpcao('PRO_PLAN')}
                  style={!raffleId ? { gridColumn: '1 / -1' } : undefined}
                >
                  Plano Pro • R$ 49,90/mês
                </button>
              </div>

              <div className={style.ruleNotice}>
                {opcao === 'SINGLE_RAFFLE' ? (
                  <>
                    <strong>Preço Único (R$ 19,90):</strong> taxa única para liberar e publicar
                    esta rifa com 0% de comissão sobre as cotas vendidas.
                  </>
                ) : (
                  <>
                    <strong>Plano Organizador Pro (R$ 49,90 / 30 dias):</strong> publique
                    quantas rifas quiser durante 30 dias sem pagar taxa por campanha
                    {raffleId ? ' (já publica esta rifa agora!)' : ''}.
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
                  Deixar em rascunho
                </button>
                <button
                  type="button"
                  className={style.modalPrimaryBtn}
                  disabled={gerando}
                  onClick={() => handleGerarCobranca(opcao)}
                >
                  {gerando
                    ? 'Gerando Pix...'
                    : `Gerar Pix (${opcao === 'PRO_PLAN' ? 'R$ 49,90' : 'R$ 19,90'})`}
                </button>
              </div>
            </>
          ) : (
            <>
              <div className={style.brcodeBox}>
                <span>
                  {cobranca.chargeType === 'PRO_PLAN'
                    ? 'Plano Organizador Pro (30 dias)'
                    : 'Taxa de Publicação — Preço Único'}{' '}
                  • {formatarReal(cobranca.amount)}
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
