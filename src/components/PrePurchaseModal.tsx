import { FormEvent, useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import type { CotaPublicaView } from '@/server/services/orderService'
import style from '@/styles/rafflePublic.module.css'

interface PedidoPreCompraCriado {
  id: string
  buyerName: string
  buyerPhone: string
  buyerEmail: string | null
  totalAmount: number
  status: string
  expiresAt: string
  codes: string[]
  paymentMode: 'MANUAL' | 'AUTO' | 'BOTH'
  manualPixKey: string | null
  hasConcurrentBuyers: boolean
  concurrentBuyersCount: number
}

interface PrePurchaseModalProps {
  raffleSlug: string
  raffleTitle: string
  ticketPrice: number
  selectedTicket: CotaPublicaView
  onClose: () => void
  onBoardUpdated: () => Promise<void>
}

function formatarReal(valor: number): string {
  return valor.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  })
}

// Formata segundos restantes como MM:SS para o cronômetro regressivo de 5 minutos
function formatarCronometro(segundosTotais: number): string {
  const s = Math.max(0, segundosTotais)
  const minutos = Math.floor(s / 60)
  const segundos = s % 60
  return `${String(minutos).padStart(2, '0')}:${String(segundos).padStart(2, '0')}`
}

/**
 * Modal de pré-compra de uma cota (número ou nome).
 * - Aceita usuários cadastrados (pré-preenchendo nome/e-mail) ou visitantes.
 * - Permite cadastro mesmo quando a cota já está em pré-compra por outro usuário.
 * - Exibe cronômetro regressivo de 5 minutos e avisa quando o prazo expira.
 */
export default function PrePurchaseModal({
  raffleSlug,
  raffleTitle,
  ticketPrice,
  selectedTicket,
  onClose,
  onBoardUpdated,
}: PrePurchaseModalProps) {
  const { data: session } = useSession()

  const [buyerName, setBuyerName] = useState(session?.user?.name || '')
  const [buyerPhone, setBuyerPhone] = useState('')
  const [buyerEmail, setBuyerEmail] = useState(session?.user?.email || '')
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState('')
  const [pedido, setPedido] = useState<PedidoPreCompraCriado | null>(null)
  const [segundosRestantes, setSegundosRestantes] = useState<number>(300)
  const [pixCopiado, setPixCopiado] = useState(false)

  // Fecha o modal ao pressionar ESC
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  // Cronômetro regressivo de 5 minutos enquanto a pré-compra está ativa
  useEffect(() => {
    if (!pedido) return

    const atualizarTempo = () => {
      const restante = Math.ceil(
        (new Date(pedido.expiresAt).getTime() - Date.now()) / 1000
      )
      setSegundosRestantes(Math.max(0, restante))

      if (restante <= 0) {
        // Quando o tempo zera, sincroniza a cartela para liberar a cota no servidor
        void onBoardUpdated()
      }
    }

    atualizarTempo()
    const intervalo = setInterval(atualizarTempo, 1000)
    return () => clearInterval(intervalo)
  }, [pedido, onBoardUpdated])

  // Submete os dados do comprador para vincular à cota em estado de pré-compra (5 min)
  const handleConfirmarPreCompra = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setErro('')

    if (buyerName.trim().length < 2) {
      setErro('Informe seu nome completo para vincular a esta cota.')
      return
    }

    if (buyerPhone.trim().length < 8) {
      setErro('Informe seu WhatsApp ou telefone com DDD.')
      return
    }

    setEnviando(true)
    try {
      const resposta = await fetch(
        `/api/public/raffles/${encodeURIComponent(raffleSlug)}/orders`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ticketCodes: [selectedTicket.code],
            buyerName: buyerName.trim(),
            buyerPhone: buyerPhone.trim(),
            buyerEmail: buyerEmail.trim(),
          }),
        }
      )

      const dados = (await resposta.json()) as {
        error?: string
        order?: PedidoPreCompraCriado
      }

      if (!resposta.ok || !dados.order) {
        setErro(dados.error || 'Não foi possível registrar a pré-compra.')
        return
      }

      setPedido(dados.order)
      await onBoardUpdated()
    } catch {
      setErro('Erro de conexão ao registrar pré-compra. Tente novamente.')
    } finally {
      setEnviando(false)
    }
  }

  const handleCopiarPix = async () => {
    if (!pedido?.manualPixKey) return
    try {
      await navigator.clipboard.writeText(pedido.manualPixKey)
      setPixCopiado(true)
      setTimeout(() => setPixCopiado(false), 2000)
    } catch {
      // Sem permissão de clipboard: o usuário pode selecionar a chave manualmente
    }
  }

  const expirou = pedido !== null && segundosRestantes <= 0

  return (
    <div
      className={style.modalBackdrop}
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-modal-precompra"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className={style.modalCard}>
        <div className={style.modalHeader}>
          <div>
            <span className={style.modalEyebrow}>
              {pedido ? 'Pré-compra ativa' : 'Pré-compra de cota'}
            </span>
            <h3 id="titulo-modal-precompra" className={style.modalTitle}>
              Cota selecionada: <span className={style.modalCode}>{selectedTicket.code}</span>
            </h3>
            <p className={style.modalSubtitle}>
              {raffleTitle} • {formatarReal(ticketPrice)}
            </p>
          </div>

          <button
            type="button"
            className={style.closeBtn}
            onClick={onClose}
            aria-label="Fechar modal"
          >
            ✕
          </button>
        </div>

        {/* Etapa 1 do Modal: Preenchimento dos dados do comprador */}
        {!pedido ? (
          <form className={style.modalBody} onSubmit={handleConfirmarPreCompra} noValidate>
            {selectedTicket.status === 'RESERVED' && (
              <div className={style.concurrentNotice}>
                <strong>Cota em pré-compra concorrente:</strong> já existe(m){' '}
                {selectedTicket.prePurchaseCount} pessoa(s) interessada(s) nesta cota.
                Você também pode se cadastrar — <strong>quem pagar primeiro</strong> fica como
                comprador definitivo!
              </div>
            )}

            <div className={style.ruleNotice}>
              Ao confirmar, seus dados ficam vinculados a esta cota em{' '}
              <strong>pré-compra por até 5 minutos</strong>. Caso o pagamento não seja
              realizado dentro do prazo, a cota volta ao estado inicial.
            </div>

            <div className={style.modalField}>
              <label htmlFor="buyer_name">Seu nome completo *</label>
              <input
                id="buyer_name"
                type="text"
                className={style.modalInput}
                value={buyerName}
                onChange={(e) => setBuyerName(e.target.value)}
                placeholder="Ex.: Maria Oliveira"
                disabled={enviando}
                autoFocus
              />
            </div>

            <div className={style.modalField}>
              <label htmlFor="buyer_phone">WhatsApp / Telefone com DDD *</label>
              <input
                id="buyer_phone"
                type="tel"
                className={style.modalInput}
                value={buyerPhone}
                onChange={(e) => setBuyerPhone(e.target.value)}
                placeholder="(11) 99999-9999"
                disabled={enviando}
              />
            </div>

            <div className={style.modalField}>
              <label htmlFor="buyer_email">E-mail (opcional)</label>
              <input
                id="buyer_email"
                type="email"
                className={style.modalInput}
                value={buyerEmail}
                onChange={(e) => setBuyerEmail(e.target.value)}
                placeholder="voce@email.com"
                disabled={enviando}
              />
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
                disabled={enviando}
              >
                Cancelar
              </button>
              <button
                type="submit"
                className={style.modalPrimaryBtn}
                disabled={enviando}
              >
                {enviando ? 'Registrando pré-compra...' : 'Confirmar pré-compra (5 min)'}
              </button>
            </div>
          </form>
        ) : (
          /* Etapa 2 do Modal: Cronômetro de 5 minutos e resumo para pagamento */
          <div className={style.modalBody}>
            <div
              className={`${style.timerBox} ${expirou ? style.timerExpired : ''}`}
            >
              <span>
                {expirou
                  ? 'Prazo de pré-compra expirado'
                  : 'Tempo restante para concluir o pagamento'}
              </span>
              <strong>{formatarCronometro(segundosRestantes)}</strong>
            </div>

            {expirou ? (
              <div className={style.modalError}>
                Os 5 minutos expiraram sem confirmação de pagamento. A cota{' '}
                <strong>{pedido.codes.join(', ')}</strong> voltou ao estado inicial
                (caso não haja outro comprador ativo).
              </div>
            ) : (
              <>
                <div className={style.orderSummary}>
                  <div>
                    <span>Comprador vinculado</span>
                    <strong>{pedido.buyerName}</strong>
                  </div>
                  <div>
                    <span>WhatsApp</span>
                    <strong>{pedido.buyerPhone}</strong>
                  </div>
                  <div>
                    <span>Valor total</span>
                    <strong>{formatarReal(pedido.totalAmount)}</strong>
                  </div>
                  <div>
                    <span>Pedido</span>
                    <strong>#{pedido.id.slice(-8).toUpperCase()}</strong>
                  </div>
                </div>

                {pedido.hasConcurrentBuyers && (
                  <div className={style.concurrentNotice}>
                    Existem <strong>{pedido.concurrentBuyersCount} pessoas</strong> em
                    pré-compra nesta cota agora. Conclua o pagamento antes para garantir
                    seu nome definitivamente neste slot!
                  </div>
                )}

                {pedido.manualPixKey && (
                  <div className={style.pixBox}>
                    <span>Chave Pix do organizador</span>
                    <div className={style.pixRow}>
                      <code>{pedido.manualPixKey}</code>
                      <button
                        type="button"
                        className={style.copyPixBtn}
                        onClick={handleCopiarPix}
                      >
                        {pixCopiado ? 'Copiada!' : 'Copiar'}
                      </button>
                    </div>
                  </div>
                )}

                <div className={style.ruleNotice}>
                  O checkout Pix completo (envio de comprovante manual com aprovação no
                  painel + QR Code de baixa automática) será conectado na{' '}
                  <strong>Fase 4</strong>.
                </div>
              </>
            )}

            <div className={style.modalActions}>
              <button
                type="button"
                className={style.modalPrimaryBtn}
                onClick={onClose}
              >
                Voltar para a cartela
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
