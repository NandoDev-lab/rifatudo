import type { NextApiRequest, NextApiResponse } from 'next'
import { BoardType, PrizeType } from '@prisma/client'
import { listarRifasPublicas } from '@/server/services/raffleService'
import {
  gerarFingerprintAuxiliar,
  lerSessaoFilaExistente,
} from '@/server/services/queueSession'
import { registrarVisitanteAtivo } from '@/server/services/visitorTelemetry'

/**
 * Endpoint GET /api/raffles/public
 * Lista rifas ativas com visibilidade PUBLIC para a vitrine da plataforma,
 * suportando busca textual e filtros por tipo de cartela e tipo de prêmio.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', ['GET'])
    return res.status(405).json({ error: 'Método não permitido.' })
  }

  // Garante contagens atualizadas da vitrine sem cache obsoleto
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate')

  // Telemetria leve em memória de visitantes navegando na vitrine pública (zero escrita no BD)
  const chaveVisitante =
    lerSessaoFilaExistente(req) || `anon_${gerarFingerprintAuxiliar(req)}`
  registrarVisitanteAtivo(chaveVisitante)

  const search = Array.isArray(req.query.search)
    ? req.query.search[0]
    : req.query.search
  const rawBoard = Array.isArray(req.query.boardType)
    ? req.query.boardType[0]
    : req.query.boardType
  const rawPrize = Array.isArray(req.query.prizeType)
    ? req.query.prizeType[0]
    : req.query.prizeType

  const boardType =
    rawBoard === 'NUMBERS' || rawBoard === 'NAMES'
      ? (rawBoard as BoardType)
      : undefined
  const prizeType =
    rawPrize === 'CASH' || rawPrize === 'OBJECT'
      ? (rawPrize as PrizeType)
      : undefined

  try {
    const raffles = await listarRifasPublicas({
      search,
      boardType,
      prizeType,
    })

    return res.status(200).json({ raffles })
  } catch (erro) {
    console.error('[api/raffles/public] Erro ao consultar vitrine:', erro)
    return res.status(500).json({ error: 'Erro interno ao carregar a vitrine de rifas.' })
  }
}
