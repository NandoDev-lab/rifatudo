import crypto from 'node:crypto'
import QRCode from 'qrcode'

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
  qrCodeImage: string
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

/**
 * Normaliza a chave Pix cadastrada pelo criador para o formato aceito no BR Code EMV:
 * - Remove pontos/traços/barras de CPF ou CNPJ;
 * - Mantém e-mail, chave aleatória (UUID) e telefone internacional (+55...) intactos.
 */
export function normalizarChavePixParaEmv(chaveBruta: string): string {
  const chave = chaveBruta.trim()
  if (!chave) return ''

  // Se for e-mail, UUID ou telefone já com +55, mantém como está
  if (chave.includes('@') || chave.startsWith('+')) {
    return chave
  }

  // Se for chave aleatória (UUID com hifens e letras hexadecimais)
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(chave)) {
    return chave
  }

  // Se contiver apenas dígitos e separadores de máscara (CPF/CNPJ/telefone)
  const apenasDigitos = chave.replace(/\D/g, '')
  if (apenasDigitos.length === 11 || apenasDigitos.length === 14) {
    return apenasDigitos
  }

  return chave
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
 * Monta um payload Pix Copia-e-Cola (BR Code EMV) estruturalmente válido com CRC16,
 * utilizando a chave Pix cadastrada pelo criador e o valor exato do pedido.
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
  const chaveNormalizada = normalizarChavePixParaEmv(chavePix)

  const merchantAccount = emv(
    '26',
    emv('00', 'br.gov.bcb.pix') + emv('01', chaveNormalizada.slice(0, 77))
  )

  const nomeLimpo =
    recebedor
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^A-Za-z0-9 ]/g, '')
      .toUpperCase()
      .slice(0, 25) || 'RIFATUDO'

  const cidadeLimpa =
    cidade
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
 * Gera uma imagem PNG Data URL de QR Code escaneável por qualquer app bancário.
 */
export async function gerarQrCodeDataUrl(payload: string): Promise<string> {
  return QRCode.toDataURL(payload, {
    width: 240,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#1a1333',
      light: '#ffffff',
    },
  })
}

/**
 * Gera o BR Code e a imagem QR Code escaneável a partir da chave Pix do criador da rifa.
 */
export async function gerarPixManualDoCriador({
  chavePix,
  valor,
  orderId,
  nomeOrganizador,
}: {
  chavePix: string
  valor: number
  orderId: string
  nomeOrganizador?: string
}): Promise<{ payload: string; qrCodeImage: string }> {
  const payload = gerarPayloadPixEmv({
    chavePix,
    valor,
    txid: `RT${orderId.slice(-10).toUpperCase()}`,
    recebedor: nomeOrganizador || 'ORGANIZADOR RIFATUDO',
  })
  const qrCodeImage = await gerarQrCodeDataUrl(payload)
  return { payload, qrCodeImage }
}

/**
 * Provedor simulador local para desenvolvimento e testes ponta a ponta.
 * Gera cobrança BR Code válida + QR Code e permite confirmar via /api/webhooks/pix.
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

    const qrCodeImage = await gerarQrCodeDataUrl(qrCodePayload)

    return {
      providerRef,
      qrCodePayload,
      qrCodeImage,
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
