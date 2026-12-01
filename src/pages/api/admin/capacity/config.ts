import type { NextApiRequest, NextApiResponse } from 'next'
import { getServerSession } from 'next-auth/next'
import { z } from 'zod'
import { authOptions } from '@/server/auth'
import { usuarioEhAdmin } from '@/server/authAdmin'
import {
  atualizarConfiguracaoCapacidade,
  atualizarLimiteIndividualRifa,
} from '@/server/services/queueService'

const esquemaConfigGlobal = z.object({
  scope: z.literal('global').default('global'),
  defaultRaffleLimit: z.coerce.number().int().min(1).max(5000).optional(),
  globalMaxConcurrent: z.coerce.number().int().min(1).max(20000).optional(),
  grantTtlSeconds: z.coerce.number().int().min(10).max(300).optional(),
  waitingTtlSeconds: z.coerce.number().int().min(20).max(600).optional(),
})

const esquemaConfigRifa = z.object({
  scope: z.literal('raffle'),
  raffleId: z.string().trim().min(5, 'ID da rifa inválido.'),
  maxConcurrentOps: z
    .union([z.coerce.number().int().min(1).max(5000), z.null()])
    .optional(),
})

/**
 * Endpoint PATCH /api/admin/capacity/config
 * Restrito ao administrador da plataforma.
 * Permite alterar dinamicamente (sem editar código ou reiniciar servidor):
 * - Limite padrão por rifa, limite global de segurança e TTLs da fila;
 * - Limite individual de uma rifa específica (ou null para voltar ao padrão global).
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== 'PATCH') {
    res.setHeader('Allow', ['PATCH'])
    return res.status(405).json({ error: 'Método não permitido.' })
  }

  const session = await getServerSession(req, res, authOptions)
  if (!session?.user?.id) {
    return res.status(401).json({ error: 'Autenticação necessária.' })
  }

  const ehAdmin = await usuarioEhAdmin(session.user.id, session.user.email)
  if (!ehAdmin) {
    return res.status(403).json({
      error: 'Acesso restrito ao administrador da plataforma.',
    })
  }

  const scope = req.body?.scope === 'raffle' ? 'raffle' : 'global'

  try {
    if (scope === 'raffle') {
      const validacao = esquemaConfigRifa.safeParse(req.body)
      if (!validacao.success) {
        return res.status(400).json({
          error:
            validacao.error.issues[0]?.message ||
            'Parâmetros de limite da rifa inválidos.',
        })
      }

      const resultado = await atualizarLimiteIndividualRifa(
        validacao.data.raffleId,
        validacao.data.maxConcurrentOps ?? null
      )

      return res.status(200).json({
        message:
          resultado.maxConcurrentOps == null
            ? 'Rifa restaurada para o limite padrão global.'
            : `Limite da rifa atualizado para ${resultado.maxConcurrentOps} operações simultâneas.`,
        raffle: resultado,
      })
    }

    const validacao = esquemaConfigGlobal.safeParse(req.body)
    if (!validacao.success) {
      return res.status(400).json({
        error:
          validacao.error.issues[0]?.message ||
          'Parâmetros de configuração global inválidos.',
      })
    }

    const config = await atualizarConfiguracaoCapacidade(
      {
        defaultRaffleLimit: validacao.data.defaultRaffleLimit,
        globalMaxConcurrent: validacao.data.globalMaxConcurrent,
        grantTtlSeconds: validacao.data.grantTtlSeconds,
        waitingTtlSeconds: validacao.data.waitingTtlSeconds,
      },
      session.user.id
    )

    return res.status(200).json({
      message: 'Limites globais de capacidade atualizados com sucesso!',
      config,
    })
  } catch (erro) {
    console.error('[api/admin/capacity/config] Erro ao salvar limites:', erro)
    const mensagem =
      erro instanceof Error
        ? erro.message
        : 'Não foi possível salvar a configuração de capacidade.'
    return res.status(400).json({ error: mensagem })
  }
}
