import { useEffect, useState } from 'react'
import type { ResultadoSorteioView } from '@/server/services/drawService'
import style from '@/styles/draw.module.css'

interface AnimatedDrawModalProps {
  draw: ResultadoSorteioView
  showFullWinnerContact?: boolean
  onClose: () => void
}

// Peças decorativas de confete com posições, cores e atrasos variados (CSS puro)
const CONFETES = [
  { left: '8%', bg: '#fbbf24', delay: '0s' },
  { left: '16%', bg: '#a78bfa', delay: '0.4s' },
  { left: '25%', bg: '#34d399', delay: '0.2s' },
  { left: '34%', bg: '#f472b6', delay: '0.7s' },
  { left: '43%', bg: '#fbbf24', delay: '0.1s' },
  { left: '52%', bg: '#60a5fa', delay: '0.5s' },
  { left: '61%', bg: '#a78bfa', delay: '0.3s' },
  { left: '70%', bg: '#34d399', delay: '0.8s' },
  { left: '79%', bg: '#fbbf24', delay: '0.2s' },
  { left: '88%', bg: '#f472b6', delay: '0.6s' },
]

/**
 * Modal do Sorteador Automático Animado do RifaTudo.
 * Consome o resultado oficial já sorteado criptograficamente no servidor e conduz
 * a revelação em 3 etapas: contagem regressiva -> roleta desacelerando -> ganhador + auditoria.
 */
export default function AnimatedDrawModal({
  draw,
  showFullWinnerContact = false,
  onClose,
}: AnimatedDrawModalProps) {
  const [fase, setFase] = useState<'countdown' | 'spinning' | 'revealed'>(
    'countdown'
  )
  const [contagem, setContagem] = useState(3)
  const [indiceAtual, setIndiceAtual] = useState(0)
  const [cicloReplay, setCicloReplay] = useState(0)

  const lista =
    draw.participants.length > 0
      ? draw.participants
      : [
          {
            ticketId: 'winner',
            code: draw.winnerCode,
            buyerDisplayName: draw.winnerDisplayName,
          },
        ]

  // Orquestra as 3 fases da animação sem alterar o resultado oficial vindo do servidor
  useEffect(() => {
    setFase('countdown')
    setContagem(3)

    const timers: Array<ReturnType<typeof setTimeout>> = []

    // Contagem 3 -> 2 -> 1
    timers.push(setTimeout(() => setContagem(2), 750))
    timers.push(setTimeout(() => setContagem(1), 1500))

    // Início do giro da roleta com desaceleração progressiva (24 passos até cravar o vencedor)
    timers.push(
      setTimeout(() => {
        setFase('spinning')
        const passos = 24
        let acumuladoMs = 0

        for (let passo = 0; passo < passos; passo++) {
          // Desaceleração quadrática para criar suspense realista
          const atrasoPasso = 55 + Math.floor((passo / passos) ** 2 * 260)
          acumuladoMs += atrasoPasso

          const timerPasso = setTimeout(() => {
            if (passo === passos - 1) {
              setFase('revealed')
            } else {
              setIndiceAtual((prev) => (prev + 1) % lista.length)
            }
          }, acumuladoMs)

          timers.push(timerPasso)
        }
      }, 2250)
    )

    return () => {
      for (const t of timers) clearTimeout(t)
    }
  }, [lista.length, cicloReplay])

  const itemAtual = lista[indiceAtual % lista.length]
  const dataSorteioFormatada = new Date(draw.drawnAt).toLocaleString('pt-BR')

  return (
    <div
      className={style.backdrop}
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-sorteador"
    >
      <div className={style.stage}>
        <button
          type="button"
          className={style.closeBtn}
          onClick={onClose}
          aria-label="Fechar sorteador"
        >
          ✕
        </button>

        {/* Confetes na fase de revelação */}
        {fase === 'revealed' && (
          <div className={style.confettiLayer} aria-hidden="true">
            {CONFETES.map((confete, idx) => (
              <span
                key={idx}
                className={style.confettiPiece}
                style={{
                  left: confete.left,
                  backgroundColor: confete.bg,
                  animationDelay: confete.delay,
                }}
              />
            ))}
          </div>
        )}

        <span className={style.eyebrow}>
          {fase === 'revealed'
            ? 'Ganhador Oficial Revelado!'
            : 'Sorteador Oficial RifaTudo'}
        </span>

        <h2 id="titulo-sorteador" className={style.title}>
          {draw.raffleTitle}
        </h2>

        {fase === 'countdown' && (
          <>
            <div className={style.countdownCircle}>{contagem}</div>
            <p className={style.phaseCaption}>
              Preparando {draw.eligibleCount} cota(s) confirmada(s) para o sorteio...
            </p>
          </>
        )}

        {fase === 'spinning' && (
          <>
            <div className={style.drumBox}>
              <span className={style.drumCode}>{itemAtual.code}</span>
              <span className={style.drumBuyer}>{itemAtual.buyerDisplayName}</span>
            </div>
            <p className={style.phaseCaption}>
              Sorteando entre {draw.eligibleCount} cota(s) paga(s)...
            </p>
          </>
        )}

        {fase === 'revealed' && (
          <>
            <div className={style.winnerCard}>
              <span className={style.winnerCode}>{draw.winnerCode}</span>
              <strong className={style.winnerName}>
                {showFullWinnerContact && draw.winnerFullName
                  ? draw.winnerFullName
                  : draw.winnerDisplayName}
              </strong>
              {showFullWinnerContact && draw.winnerPhone && (
                <span className={style.winnerPhone}>
                  WhatsApp: {draw.winnerPhone}
                </span>
              )}
            </div>

            <div className={style.auditBox}>
              <span>
                <strong>Participantes elegíveis:</strong> {draw.eligibleCount} cota(s) paga(s)
              </span>
              <span>
                <strong>Realizado em:</strong> {dataSorteioFormatada}
              </span>
              <span>
                <strong>Auditoria SHA-256:</strong>
              </span>
              <code>{draw.auditHash}</code>
            </div>

            <div className={style.actionRow}>
              <button
                type="button"
                className={style.secondaryBtn}
                onClick={() => setCicloReplay((c) => c + 1)}
              >
                Rever animação
              </button>
              <button
                type="button"
                className={style.primaryBtn}
                onClick={onClose}
              >
                Concluir
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
