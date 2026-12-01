import { ChangeEvent, FormEvent, useCallback, useEffect, useState } from 'react'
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
  manualPixPayload: string | null
  manualPixQrCode: string | null
  hasConcurrentBuyers: boolean
  concurrentBuyersCount: number
}

interface CobrancaPixAuto {
  orderId: string
  paymentId: string
  providerRef: string
  qrCodePayload: string
  qrCodeImage: string
  amount: number
  expiresAt: string
  isSimulated: boolean
}

interface PrePurchaseModalProps {
  raffleSlug: string
  raffleTitle: string
  ticketPrice: number
  selectedTickets: CotaPublicaView[]
  queueEntryId?: string | null
  queueToken?: string | null
  onClose: () => void
  onBoardUpdated: () => Promise<void>
  onRequestNewQueueSlot?: () => Promise<{ entryId: string; queueToken: string } | null>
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
 * Modal de pré-compra + checkout Pix híbrido (Pix Automático e Pix Manual).
 * - Aceita usuários cadastrados (pré-preenchendo nome/e-mail) ou visitantes.
 * - Permite múltiplos interessados em pré-compra na mesma cota.
 * - Quem concluir o pagamento primeiro garante definitivamente o slot da cota.
 */
export default function PrePurchaseModal({
  raffleSlug,
  raffleTitle,
  ticketPrice,
  selectedTickets,
  queueEntryId,
  queueToken,
  onClose,
  onBoardUpdated,
  onRequestNewQueueSlot,
}: PrePurchaseModalProps) {
  const { data: session } = useSession()
  const valorTotalSelecionado = Number(
    (ticketPrice * selectedTickets.length).toFixed(2)
  )
  const codigosSelecionadosTexto = selectedTickets.map((t) => t.code).join(', ')
  const cotasConcorrentes = selectedTickets.filter(
    (t) => t.status === 'RESERVED'
  )

  const [tokenAtual, setTokenAtual] = useState<string | null>(queueToken ?? null)
  const [entryIdAtual, setEntryIdAtual] = useState<string | null>(queueEntryId ?? null)
  const [vagaConsumida, setVagaConsumida] = useState(false)
  const [buyerName, setBuyerName] = useState(session?.user?.name || '')
  const [buyerPhone, setBuyerPhone] = useState('')
  const [buyerEmail, setBuyerEmail] = useState(session?.user?.email || '')
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState('')
  const [pedido, setPedido] = useState<PedidoPreCompraCriado | null>(null)
  const [statusPedido, setStatusPedido] = useState<string>('PENDING')
  const [segundosRestantes, setSegundosRestantes] = useState<number>(300)

  // Estados do Checkout Pix (Automático e Manual)
  const [abaPagamento, setAbaPagamento] = useState<'AUTO' | 'MANUAL'>('AUTO')
  const [cobrancaAuto, setCobrancaAuto] = useState<CobrancaPixAuto | null>(null)
  const [carregandoAuto, setCarregandoAuto] = useState(false)
  const [simulandoPix, setSimulandoPix] = useState(false)
  const [enviandoComprovante, setEnviandoComprovante] = useState(false)
  const [comprovanteUrl, setComprovanteUrl] = useState<string | null>(null)
  const [copiadoTexto, setCopiadoTexto] = useState<string | null>(null)

  // Modal permanece aberto contra cliques externos ou ESC acidentais; fecha apenas pelos botões explícitos

  // Sincroniza token caso uma nova vaga seja recebida via props
  useEffect(() => {
    if (queueToken) setTokenAtual(queueToken)
    if (queueEntryId) setEntryIdAtual(queueEntryId)
  }, [queueToken, queueEntryId])

  // Libera imediatamente a vaga de atendimento se o comprador fechar a aba antes de registrar a pré-compra
  useEffect(() => {
    if (pedido || vagaConsumida || !entryIdAtual) return
    const aoSair = () => {
      try {
        const url = `/api/public/raffles/${encodeURIComponent(raffleSlug)}/queue/release`
        navigator.sendBeacon(
          url,
          new Blob([JSON.stringify({ entryId: entryIdAtual, reason: 'CANCELLED' })], {
            type: 'application/json',
          })
        )
      } catch {
        // TTL automático no servidor garante a liberação
      }
    }
    window.addEventListener('pagehide', aoSair)
    return () => window.removeEventListener('pagehide', aoSair)
  }, [pedido, vagaConsumida, entryIdAtual, raffleSlug])

  // Libera explicitamente a vaga caso o comprador clique em Cancelar/Fechar antes de concluir a pré-compra
  const handleFecharModal = () => {
    if (!pedido && !vagaConsumida && entryIdAtual) {
      void fetch(
        `/api/public/raffles/${encodeURIComponent(raffleSlug)}/queue/release`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ entryId: entryIdAtual, reason: 'CANCELLED' }),
        }
      ).catch(() => {
        // Coberto pelo TTL
      })
    }
    onClose()
  }

  // Gera ou recupera a cobrança Pix Automático (BR Code EMV)
  const carregarPixAutomatico = useCallback(async (orderId: string) => {
    setCarregandoAuto(true)
    setErro('')
    try {
      const resposta = await fetch(`/api/public/orders/${orderId}/pix-auto`, {
        method: 'POST',
      })
      const dados = (await resposta.json()) as {
        payment?: CobrancaPixAuto
        error?: string
      }
      if (!resposta.ok || !dados.payment) {
        setErro(dados.error || 'Não foi possível gerar o código Pix automático.')
        return
      }
      setCobrancaAuto(dados.payment)
    } catch {
      setErro('Erro de conexão ao gerar o Pix automático.')
    } finally {
      setCarregandoAuto(false)
    }
  }, [])

  // Cronômetro regressivo de 5 minutos enquanto a pré-compra está pendente
  useEffect(() => {
    if (!pedido || statusPedido !== 'PENDING') return

    const atualizarTempo = () => {
      const restante = Math.ceil(
        (new Date(pedido.expiresAt).getTime() - Date.now()) / 1000
      )
      setSegundosRestantes(Math.max(0, restante))

      if (restante <= 0) {
        setStatusPedido('EXPIRED')
      }
    }

    atualizarTempo()
    const intervalo = setInterval(atualizarTempo, 1000)
    return () => clearInterval(intervalo)
  }, [pedido, statusPedido])

  // Ao expirar no modal, aguarda 900ms para garantir virada no servidor e atualiza a cartela
  useEffect(() => {
    if (statusPedido !== 'EXPIRED') return
    const timer = setTimeout(() => {
      void onBoardUpdated()
    }, 900)
    return () => clearTimeout(timer)
  }, [statusPedido, onBoardUpdated])

  // Submete os dados do comprador para registrar pré-compra de 5 minutos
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

    if (!buyerEmail.trim() || !buyerEmail.includes('@')) {
      setErro('Informe um e-mail válido para receber o comprovante da cota e o aviso do sorteio.')
      return
    }

    setEnviando(true)
    try {
      let tokenParaEnvio = tokenAtual

      // Se a autorização anterior já foi consumida em erro recuperável ou expirou, solicita nova vaga
      if (!tokenParaEnvio && onRequestNewQueueSlot) {
        const novaVaga = await onRequestNewQueueSlot()
        if (!novaVaga) {
          // O comprador entrou na fila; o modal de fila assume o controle
          return
        }
        tokenParaEnvio = novaVaga.queueToken
        setTokenAtual(novaVaga.queueToken)
        setEntryIdAtual(novaVaga.entryId)
      }

      const resposta = await fetch(
        `/api/public/raffles/${encodeURIComponent(raffleSlug)}/orders`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ticketCodes: selectedTickets.map((t) => t.code),
            buyerName: buyerName.trim(),
            buyerPhone: buyerPhone.trim(),
            buyerEmail: buyerEmail.trim(),
            ...(tokenParaEnvio ? { queueToken: tokenParaEnvio } : {}),
          }),
        }
      )

      const dados = (await resposta.json()) as {
        error?: string
        order?: PedidoPreCompraCriado
        queueRequired?: boolean
      }

      if (!resposta.ok || !dados.order) {
        // Token já foi consumido/invalidado no servidor; limpa para obter um novo na próxima tentativa
        setTokenAtual(null)
        setErro(dados.error || 'Não foi possível registrar a pré-compra.')
        return
      }

      // Vaga de atendimento já foi liberada no servidor no ato da criação da pré-compra!
      setVagaConsumida(true)
      setTokenAtual(null)
      setPedido(dados.order)
      setStatusPedido(dados.order.status)

      const abaInicial =
        dados.order.paymentMode === 'MANUAL' ? 'MANUAL' : 'AUTO'
      setAbaPagamento(abaInicial)

      if (abaInicial === 'AUTO') {
        void carregarPixAutomatico(dados.order.id)
      }

      await onBoardUpdated()
    } catch {
      setErro('Erro de conexão ao registrar pré-compra. Tente novamente.')
    } finally {
      setEnviando(false)
    }
  }

  // Dispara o webhook local de confirmação para testes de Pix Automático
  const handleSimularPagamentoPix = async () => {
    if (!cobrancaAuto) return
    setErro('')
    setSimulandoPix(true)

    try {
      const resposta = await fetch('/api/webhooks/pix', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          providerRef: cobrancaAuto.providerRef,
          status: 'CONFIRMED',
        }),
      })

      const dados = (await resposta.json()) as { error?: string }
      if (!resposta.ok) {
        setErro(dados.error || 'Não foi possível confirmar o pagamento.')
        if (dados.error?.toLowerCase().includes('primeiro')) {
          setStatusPedido('SUPERSEDED')
        }
        await onBoardUpdated()
        return
      }

      setStatusPedido('PAID')
      await onBoardUpdated()
    } catch {
      setErro('Erro de conexão ao confirmar o pagamento Pix.')
    } finally {
      setSimulandoPix(false)
    }
  }

  // Envia a foto do comprovante de Pix Manual para aprovação do organizador
  const handleEnviarComprovante = async (
    event: ChangeEvent<HTMLInputElement>
  ) => {
    const arquivo = event.target.files?.[0]
    if (!arquivo || !pedido) return

    setErro('')
    if (arquivo.size > 4 * 1024 * 1024) {
      setErro('O comprovante deve ter no máximo 4 MB.')
      return
    }

    setEnviandoComprovante(true)
    try {
      const dataBase64 = await new Promise<string>((resolve, reject) => {
        const leitor = new FileReader()
        leitor.onload = () => resolve(String(leitor.result || ''))
        leitor.onerror = () => reject(new Error('Falha ao ler comprovante.'))
        leitor.readAsDataURL(arquivo)
      })

      const resposta = await fetch(`/api/public/orders/${pedido.id}/receipt`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mimeType: arquivo.type,
          dataBase64,
        }),
      })

      const dados = (await resposta.json()) as {
        receiptUrl?: string
        error?: string
      }

      if (!resposta.ok) {
        setErro(dados.error || 'Não foi possível enviar o comprovante.')
        return
      }

      setComprovanteUrl(dados.receiptUrl || null)
      setStatusPedido('AWAITING_APPROVAL')
      await onBoardUpdated()
    } catch {
      setErro('Erro de conexão ao enviar o comprovante.')
    } finally {
      setEnviandoComprovante(false)
      event.target.value = ''
    }
  }

  const handleCopiar = async (valor: string, chaveLabel: string) => {
    try {
      await navigator.clipboard.writeText(valor)
      setCopiadoTexto(chaveLabel)
      setTimeout(() => setCopiadoTexto(null), 2000)
    } catch {
      // Caso clipboard seja bloqueado pelo navegador
    }
  }

  const expirou = statusPedido === 'EXPIRED'
  const pago = statusPedido === 'PAID'
  const aguardandoAprovacao = statusPedido === 'AWAITING_APPROVAL'
  const superado = statusPedido === 'SUPERSEDED'

  return (
    <div
      className={style.modalBackdrop}
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-modal-precompra"
    >
      <div className={style.modalCard}>
        <div className={style.modalHeader}>
          <div>
            <span className={style.modalEyebrow}>
              {pago
                ? 'Compra confirmada'
                : aguardandoAprovacao
                ? 'Comprovante enviado'
                : pedido
                ? 'Pré-compra ativa'
                : 'Pré-compra de cota'}
            </span>
            <h3 id="titulo-modal-precompra" className={style.modalTitle}>
              {selectedTickets.length === 1
                ? 'Cota selecionada: '
                : `${selectedTickets.length} cotas selecionadas: `}
              <span className={style.modalCode}>{codigosSelecionadosTexto}</span>
            </h3>
            <p className={style.modalSubtitle}>
              {raffleTitle} • Total: {formatarReal(valorTotalSelecionado)}
            </p>
          </div>

          <button
            type="button"
            className={style.closeBtn}
            onClick={handleFecharModal}
            aria-label="Fechar modal"
          >
            ✕
          </button>
        </div>

        {/* Etapa 1: Formulário de dados do comprador */}
        {!pedido ? (
          <form className={style.modalBody} onSubmit={handleConfirmarPreCompra} noValidate>
            {cotasConcorrentes.length > 0 && (
              <div className={style.concurrentNotice}>
                <strong>Cota(s) em pré-compra concorrente:</strong>{' '}
                {cotasConcorrentes.map((c) => `${c.code} (${c.prePurchaseCount} int.)`).join(', ')}.
                Você também pode se cadastrar — <strong>quem pagar primeiro</strong> fica como
                comprador definitivo!
              </div>
            )}

            <div className={style.ruleNotice}>
              Ao confirmar, seus dados ficam vinculados a esta cota em{' '}
              <strong>pré-compra por até 5 minutos</strong>. Caso o pagamento não seja
              efetuado dentro do prazo, a cota volta ao estado inicial.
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
              <label htmlFor="buyer_email">E-mail * (receba confirmação e aviso do sorteio)</label>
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
                onClick={handleFecharModal}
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
          /* Etapa 2: Checkout Pix Híbrido + Cronômetro de 5 minutos */
          <div className={style.modalBody}>
            {pago ? (
              <div className={style.successBanner}>
                <strong>Pagamento confirmado!</strong>
                <span>
                  A cota <strong>{pedido.codes.join(', ')}</strong> agora está confirmada
                  definitivamente no nome de <strong>{pedido.buyerName}</strong>. Boa sorte!
                </span>
              </div>
            ) : aguardandoAprovacao ? (
              <>
                <div className={style.successBanner}>
                  <strong>Comprovante enviado com sucesso!</strong>
                  <span>
                    Seu comprovante foi encaminhado ao organizador para conferência. Assim que
                    for aprovado, seu nome ficará definitivo na cota{' '}
                    <strong>{pedido.codes.join(', ')}</strong>.
                  </span>
                </div>
                {comprovanteUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={comprovanteUrl}
                    alt="Comprovante Pix enviado"
                    className={style.receiptPreview}
                  />
                )}
              </>
            ) : superado ? (
              <div className={style.modalError}>
                Outro participante efetuou o pagamento da cota{' '}
                <strong>{pedido.codes.join(', ')}</strong> primeiro. Escolha outra cota
                disponível na cartela!
              </div>
            ) : (
              <>
                <div
                  className={`${style.timerBox} ${expirou ? style.timerExpired : ''}`}
                >
                  <span>
                    {expirou
                      ? 'Prazo de pré-compra expirado'
                      : 'Tempo restante para efetuar o pagamento'}
                  </span>
                  <strong>{formatarCronometro(segundosRestantes)}</strong>
                </div>

                {expirou ? (
                  <div className={style.modalError}>
                    Os 5 minutos expiraram sem confirmação de pagamento. A cota{' '}
                    <strong>{pedido.codes.join(', ')}</strong> voltou ao estado inicial.
                  </div>
                ) : (
                  <>
                    <div className={style.orderSummary}>
                      <div>
                        <span>Comprador</span>
                        <strong>{pedido.buyerName}</strong>
                      </div>
                      <div>
                        <span>Valor total</span>
                        <strong>{formatarReal(pedido.totalAmount)}</strong>
                      </div>
                    </div>

                    {pedido.hasConcurrentBuyers && (
                      <div className={style.concurrentNotice}>
                        Existem <strong>{pedido.concurrentBuyersCount} pessoas</strong> em
                        pré-compra nesta cota. Quem efetuar o pagamento primeiro garante o slot!
                      </div>
                    )}

                    {/* Seletor de abas quando a rifa aceita ambos os métodos Pix */}
                    {pedido.paymentMode === 'BOTH' && (
                      <div className={style.payTabs} role="tablist">
                        <button
                          type="button"
                          role="tab"
                          aria-selected={abaPagamento === 'AUTO'}
                          className={`${style.payTab} ${
                            abaPagamento === 'AUTO' ? style.payTabActive : ''
                          }`}
                          onClick={() => {
                            setAbaPagamento('AUTO')
                            if (!cobrancaAuto) void carregarPixAutomatico(pedido.id)
                          }}
                        >
                          Pix Automático
                        </button>
                        <button
                          type="button"
                          role="tab"
                          aria-selected={abaPagamento === 'MANUAL'}
                          className={`${style.payTab} ${
                            abaPagamento === 'MANUAL' ? style.payTabActive : ''
                          }`}
                          onClick={() => setAbaPagamento('MANUAL')}
                        >
                          Pix Manual (Comprovante)
                        </button>
                      </div>
                    )}

                    {/* Painel Pix Automático */}
                    {abaPagamento === 'AUTO' && (
                      <div className={style.brcodeBox}>
                        <span>Escaneie o QR Code ou copie o Pix Copia-e-Cola</span>
                        {carregandoAuto ? (
                          <p className={style.modalSubtitle}>Gerando QR Code Pix...</p>
                        ) : cobrancaAuto ? (
                          <>
                            {cobrancaAuto.qrCodeImage && (
                              <div className={style.qrBox}>
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={cobrancaAuto.qrCodeImage}
                                  alt="QR Code Pix Automático"
                                  className={style.qrImage}
                                />
                                <span className={style.qrCaption}>
                                  Abra o app do seu banco e escaneie o QR Code ({formatarReal(cobrancaAuto.amount)})
                                </span>
                              </div>
                            )}

                            <div className={style.brcodeText}>
                              {cobrancaAuto.qrCodePayload}
                            </div>
                            <div className={style.brcodeActions}>
                              <button
                                type="button"
                                className={style.copyPixBtn}
                                onClick={() =>
                                  handleCopiar(cobrancaAuto.qrCodePayload, 'brcode')
                                }
                              >
                                {copiadoTexto === 'brcode'
                                  ? 'Código copiado!'
                                  : 'Copiar Pix Copia-e-Cola'}
                              </button>

                              {cobrancaAuto.isSimulated && (
                                <button
                                  type="button"
                                  className={style.simPayBtn}
                                  disabled={simulandoPix}
                                  onClick={handleSimularPagamentoPix}
                                >
                                  {simulandoPix
                                    ? 'Confirmando Pix...'
                                    : 'Simular pagamento Pix (Local)'}
                                </button>
                              )}
                            </div>
                          </>
                        ) : null}
                      </div>
                    )}

                    {/* Painel Pix Manual com QR Code gerado a partir da chave Pix do criador */}
                    {abaPagamento === 'MANUAL' && (
                      <>
                        {pedido.manualPixQrCode && (
                          <div className={style.brcodeBox}>
                            <span>1. Escaneie o QR Code Pix do organizador</span>
                            <div className={style.qrBox}>
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={pedido.manualPixQrCode}
                                alt="QR Code Pix do organizador da rifa"
                                className={style.qrImage}
                              />
                              <span className={style.qrCaption}>
                                Valor preenchido automaticamente: {formatarReal(pedido.totalAmount)}
                              </span>
                            </div>

                            {pedido.manualPixPayload && (
                              <div className={style.brcodeActions}>
                                <button
                                  type="button"
                                  className={style.copyPixBtn}
                                  onClick={() =>
                                    handleCopiar(pedido.manualPixPayload || '', 'manual_brcode')
                                  }
                                >
                                  {copiadoTexto === 'manual_brcode'
                                    ? 'Pix Copia-e-Cola copiado!'
                                    : 'Copiar Pix Copia-e-Cola'}
                                </button>
                              </div>
                            )}
                          </div>
                        )}

                        {pedido.manualPixKey && (
                          <div className={style.pixBox}>
                            <span>Ou copie a chave Pix cadastrada pelo organizador</span>
                            <div className={style.pixRow}>
                              <code>{pedido.manualPixKey}</code>
                              <button
                                type="button"
                                className={style.copyPixBtn}
                                onClick={() =>
                                  handleCopiar(pedido.manualPixKey || '', 'chave')
                                }
                              >
                                {copiadoTexto === 'chave' ? 'Copiada!' : 'Copiar chave'}
                              </button>
                            </div>
                          </div>
                        )}

                        <label htmlFor="comprovante_pix" className={style.receiptDrop}>
                          <strong>
                            {enviandoComprovante
                              ? 'Enviando comprovante...'
                              : '2. Clique aqui para enviar a foto do comprovante'}
                          </strong>
                          <span>PNG, JPG ou WEBP (até 4 MB)</span>
                        </label>
                        <input
                          id="comprovante_pix"
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className={style.hiddenFile}
                          onChange={handleEnviarComprovante}
                          disabled={enviandoComprovante}
                        />
                      </>
                    )}
                  </>
                )}
              </>
            )}

            {erro && (
              <p className={style.modalError} role="alert">
                {erro}
              </p>
            )}

            <div className={style.modalActions}>
              <button
                type="button"
                className={style.modalPrimaryBtn}
                onClick={onClose}
              >
                {pago ? 'Ver minha cota na cartela' : 'Fechar'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
