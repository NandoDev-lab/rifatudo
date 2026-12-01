import { useEffect, useRef, useState } from 'react'
import style from '@/styles/rafflePublic.module.css'

export interface VagaFilaAutorizada {
  entryId: string
  queueToken: string
  expiresAt: string | null
}

interface QueueWaitingModalProps {
  raffleSlug: string
  raffleTitle: string
  entryId: string
  initialPosition: number
  initialTotalWaiting: number
  initialPollIntervalMs: number
  initialMessage: string
  onAdmitted: (vaga: VagaFilaAutorizada) => void
  onCancel: () => void
}

/**
 * Modal de fila de espera exibido somente quando a rifa (ou limite global) atinge
 * sua capacidade de operações simultâneas no instante em que o comprador inicia a compra.
 * - Atualiza a posição periodicamente via polling controlado.
 * - Não estima tempo de espera artificial sem dados históricos.
 * - Protegido contra fechamento acidental fora do modal (fecha apenas pelo botão "Sair da fila").
 */
export default function QueueWaitingModal({
  raffleSlug,
  raffleTitle,
  entryId,
  initialPosition,
  initialTotalWaiting,
  initialPollIntervalMs,
  initialMessage,
  onAdmitted,
  onCancel,
}: QueueWaitingModalProps) {
  const [position, setPosition] = useState(initialPosition)
  const [totalWaiting, setTotalWaiting] = useState(initialTotalWaiting)
  const [statusTexto, setStatusTexto] = useState<'WAITING' | 'ADMITTED' | 'EXPIRED'>(
    'WAITING'
  )
  const [mensagem, setMensagem] = useState(initialMessage)
  const [erro, setErro] = useState('')
  const [saindo, setSaindo] = useState(false)
  const pollDelayRef = useRef(Math.max(2000, initialPollIntervalMs || 3000))
  const admitidoRef = useRef(false)

  // Consulta periodicamente o status na fila e avança automaticamente assim que liberar vaga
  useEffect(() => {
    let cancelado = false
    let timer: ReturnType<typeof setTimeout> | null = null

    const consultar = async () => {
      if (cancelado || admitidoRef.current) return

      try {
        const resposta = await fetch(
          `/api/public/raffles/${encodeURIComponent(
            raffleSlug
          )}/queue/status?entryId=${encodeURIComponent(entryId)}&t=${Date.now()}`,
          { cache: 'no-store' }
        )

        const dados = (await resposta.json()) as {
          queue?: {
            entryId: string
            status: 'WAITING' | 'ADMITTED' | 'COMPLETED' | 'CANCELLED' | 'EXPIRED' | 'FAILED'
            queueToken: string | null
            expiresAt: string | null
            position: number
            totalWaiting: number
            pollIntervalMs: number
            message: string
          }
          error?: string
          retryAfterSeconds?: number
        }

        if (cancelado) return

        if (resposta.status === 429) {
          const esperaMs = Math.max(3000, (dados.retryAfterSeconds ?? 4) * 1000)
          timer = setTimeout(() => void consultar(), esperaMs)
          return
        }

        if (!resposta.ok || !dados.queue) {
          setErro(dados.error || 'Não foi possível atualizar sua posição na fila.')
          timer = setTimeout(() => void consultar(), 4000)
          return
        }

        setErro('')
        const q = dados.queue

        if (q.status === 'ADMITTED' && q.queueToken) {
          admitidoRef.current = true
          setStatusTexto('ADMITTED')
          setMensagem(
            q.message || 'Sua vez chegou! Vaga liberada para continuar sua pré-compra.'
          )
          // Breve confirmação visual antes de abrir o formulário de pré-compra
          setTimeout(() => {
            if (!cancelado) {
              onAdmitted({
                entryId: q.entryId,
                queueToken: q.queueToken as string,
                expiresAt: q.expiresAt,
              })
            }
          }, 450)
          return
        }

        if (q.status === 'WAITING') {
          setPosition(q.position)
          setTotalWaiting(q.totalWaiting)
          setMensagem(q.message)
          pollDelayRef.current = Math.max(2000, q.pollIntervalMs || 3000)
          timer = setTimeout(() => void consultar(), pollDelayRef.current)
          return
        }

        setStatusTexto('EXPIRED')
        setMensagem(
          q.message ||
            'Sua solicitação na fila foi encerrada. Clique em fechar e tente novamente.'
        )
      } catch {
        if (!cancelado) {
          setErro('Oscilação de conexão ao consultar a fila. Tentando novamente...')
          timer = setTimeout(() => void consultar(), 4000)
        }
      }
    }

    timer = setTimeout(() => void consultar(), pollDelayRef.current)

    return () => {
      cancelado = true
      if (timer) clearTimeout(timer)
    }
  }, [raffleSlug, entryId, onAdmitted])

  // Libera a entrada da fila via sendBeacon caso o usuário feche a aba do navegador
  useEffect(() => {
    const aoSairDaPagina = () => {
      if (admitidoRef.current) return
      try {
        const url = `/api/public/raffles/${encodeURIComponent(raffleSlug)}/queue/release`
        navigator.sendBeacon(
          url,
          new Blob([JSON.stringify({ entryId, reason: 'CANCELLED' })], {
            type: 'application/json',
          })
        )
      } catch {
        // Fallback coberto pelo TTL automático no servidor
      }
    }

    window.addEventListener('pagehide', aoSairDaPagina)
    return () => window.removeEventListener('pagehide', aoSairDaPagina)
  }, [raffleSlug, entryId])

  const handleSairDaFila = async () => {
    setSaindo(true)
    try {
      await fetch(
        `/api/public/raffles/${encodeURIComponent(raffleSlug)}/queue/release`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ entryId, reason: 'CANCELLED' }),
        }
      )
    } catch {
      // Mesmo se falhar rede, TTL do servidor libera automaticamente
    } finally {
      setSaindo(false)
      onCancel()
    }
  }

  return (
    <div
      className={style.modalBackdrop}
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-modal-fila"
    >
      <div className={style.modalCard}>
        <div className={style.modalHeader}>
          <div>
            <span className={style.modalEyebrow}>
              {statusTexto === 'ADMITTED'
                ? 'Vaga liberada'
                : statusTexto === 'EXPIRED'
                ? 'Sessão encerrada'
                : 'Fila de atendimento'}
            </span>
            <h3 id="titulo-modal-fila" className={style.modalTitle}>
              {statusTexto === 'ADMITTED'
                ? 'Sua vez chegou!'
                : 'Aguardando disponibilidade'}
            </h3>
            <p className={style.modalSubtitle}>{raffleTitle}</p>
          </div>

          <button
            type="button"
            className={style.closeBtn}
            onClick={handleSairDaFila}
            disabled={saindo}
            aria-label="Sair da fila"
          >
            ✕
          </button>
        </div>

        <div className={style.modalBody}>
          {statusTexto === 'ADMITTED' ? (
            <div className={style.successBanner}>
              <strong>Vaga liberada para continuar!</strong>
              <span>{mensagem}</span>
            </div>
          ) : (
            <>
              <div className={style.ruleNotice}>{mensagem}</div>

              {statusTexto === 'WAITING' && (
                <div className={style.orderSummary}>
                  <div>
                    <span>Posição aproximada na fila</span>
                    <strong>#{position}</strong>
                  </div>
                  <div>
                    <span>Estado atual</span>
                    <strong>
                      Na fila ({totalWaiting}{' '}
                      {totalWaiting === 1 ? 'pessoa aguardando' : 'pessoas aguardando'})
                    </strong>
                  </div>
                </div>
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
              className={style.modalSecondaryBtn}
              onClick={handleSairDaFila}
              disabled={saindo || statusTexto === 'ADMITTED'}
            >
              {saindo ? 'Saindo...' : 'Sair da fila'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
