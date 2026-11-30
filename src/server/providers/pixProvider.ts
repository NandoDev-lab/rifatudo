import crypto from 'node:crypto'

export interface CriarCobrancaPixInput {
  orderId: string
  amount: number
  description: string
  pixKey?: string | null
  merchantName?: string
}

export interface CobrancaPixResultado {
  providerRef: string
  qrCodePayload: string
  isSimulated: boolean
}

/**
 * Interface desacoplada para provedores de Pix Automático.
 * Permite plugar Mercado Pago, Asaas ou Efí em produção mantendo o mesmo contrato.
 */
export interface PixGatewayProvider {
  readonly nome: string
  readonly isSimulated: boolean
  criarCobrancaPix(input: CriarCobrancaPixInput): Promise<CobrancaPixResultado>
}

// Formata um campo TLV no padrão EMV QRCPS (ID + tamanho com 2 dígitos + valor)
function emv(id: string, valor: string): string {
  const tamanho = String(valor.length).padStart(2, '0')
  return `${id}${tamanho}${valor}`
}

// Calcula o checksum CRC16-CCITT (polinômio 0x1021) exigido no padrão BR Code do Banco Central
function calcularCrc16Ccitt(payloadSemCrc: string): string {
  let crc = 0xffff
  for (let i = 0; i < payloadSemCrc.length; i++) {
    crc ^= payloadSemCrc.charCodeAt(i) << 8
    for (let bit = 0; bit < 8; bit++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff
      } else {
        crc = (crc << 1) & 0xffff
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0')
}

/**
 * Monta um payload Pix Copia-e-Cola (BR Code EMV) estruturalmente válido com CRC16.
 */
export function gerarPayloadPixEmv({
  chavePix,
  valor,
  txid,
  recebedor = 'RIFATUDO PLATAFORMA',
  cidade = 'SAO PAULO',
}: {
  chavePix: string
  valor: number
  txid: string
  recebedor?: string
  cidade?: string
}): string {
  const merchantAccount = emv(
    '26',
    emv('00', 'br.gov.bcb.pix') + emv('01', chavePix.slice(0, 77))
  )

  const nomeLimpo = recebedor
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9 ]/g, '')
    .toUpperCase()
    .slice(0, 25) || 'RIFATUDO'

  const cidadeLimpa = cidade
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9 ]/g, '')
    .toUpperCase()
    .slice(0, 15) || 'SAO PAULO'

  const txidLimpo = txid.replace(/[^A-Za-z0-9]/g, '').slice(0, 25) || 'RIFATUDO'

  const base =
    emv('00', '01') +
    merchantAccount +
    emv('52', '0000') +
    emv('53', '986') + // Moeda BRL (ISO 4217)
    emv('54', valor.toFixed(2)) +
    emv('58', 'BR') +
    emv('59', nomeLimpo) +
    emv('60', cidadeLimpa) +
    emv('62', emv('05', txidLimpo)) +
    '6304'

  return `${base}${calcularCrc16Ccitt(base)}`
}

/**
 * Provedor simulador local para desenvolvimento e testes ponta a ponta.
 * Gera cobrança BR Code válida e permite confirmar via endpoint oficial /api/webhooks/pix.
 */
class LocalPixSimulatorProvider implements PixGatewayProvider {
  readonly nome = 'simulator'
  readonly isSimulated = true

  async criarCobrancaPix(
    input: CriarCobrancaPixInput
  ): Promise<CobrancaPixResultado> {
    const providerRef = `pix_sim_${crypto.randomBytes(8).toString('hex')}`
    const chave = input.pixKey?.trim() || 'pagamentos@rifatudo.com.br'

    const qrCodePayload = gerarPayloadPixEmv({
      chavePix: chave,
      valor: input.amount,
      txid: `RT${input.orderId.slice(-10).toUpperCase()}`,
      recebedor: input.merchantName || 'RIFATUDO PLATAFORMA',
    })

    return {
      providerRef,
      qrCodePayload,
      isSimulated: true,
    }
  }
}

const provedorSimulador = new LocalPixSimulatorProvider()

/**
 * Retorna o provedor de Pix Automático configurado pelo ambiente.
 * Hoje retorna o simulador local funcional; preparado para expandir com provedores externos.
 */
export function obterPixGatewayProvider(): PixGatewayProvider {
  return provedorSimulador
}
