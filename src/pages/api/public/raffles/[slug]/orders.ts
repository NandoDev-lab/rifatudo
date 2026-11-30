import type { NextApiRequest, NextApiResponse } from 'next'
import { z } from 'zod'
import { criarPreCompra } from '@/server/services/orderService'

// Validação dos dados do comprador no modal de pré-compra (cadastrado ou visitante)
const esquemaPreCompra = z.object({
  ticketCodes: z
    .array(z.string().trim().min(1))
    .min(1, 'Selecione pelo menos um número ou nome.')
    .max(50, 'Você pode selecionar no máximo 50 cotas por pedido.'),
  buyerName: z
    .string()
    .trim()
    .min(2, 'Informe seu nome completo para vincular à cota.')
    .max(120, 'Nome muito longo.'),
  buyerPhone: z
    .string()
    .trim()
    .min(8, 'Informe um WhatsApp ou telefone válido para contato.')
    .max(30, 'Telefone inválido.'),
  buyerEmail: z
    .string()
    .trim()
    .email('Informe um e-mail válido para receber a confirmação da cota e o aviso do sorteio.'),
})

/**
 * Endpoint POST /api/public/raffles/[slug]/orders
 * Registra uma pré-compra com validade de 5 minutos para usuário cadastrado ou visitante.
 * Permite múltiplos compradores em pré-compra na mesma cota; quem pagar primeiro fica definitivo.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', ['POST'])
    return res.status(405).json({ error: 'Método não permitido.' })
  }

  const slug = Array.isArray(req.query.slug) ? req.query.slug[0] : req.query.slug
  if (!slug) {
    return res.status(400).json({ error: 'Slug da rifa não informado.' })
  }

  const validacao = esquemaPreCompra.safeParse(req.body)
  if (!validacao.success) {
    return res.status(400).json({
      error: validacao.error.issues[0]?.message || 'Dados de pré-compra inválidos.',
    })
  }

  try {
    const order = await criarPreCompra({
      slug,
      ticketCodes: validacao.data.ticketCodes,
      buyerName: validacao.data.buyerName,
      buyerPhone: validacao.data.buyerPhone,
      buyerEmail: validacao.data.buyerEmail || undefined,
    })

    return res.status(201).json({
      message: 'Pré-compra registrada! Efetue o pagamento em até 5 minutos para confirmar sua cota.',
      order,
    })
  } catch (erro) {
    const mensagem =
      erro instanceof Error ? erro.message : 'Não foi possível registrar sua pré-compra.'
    return res.status(400).json({ error: mensagem })
  }
}
