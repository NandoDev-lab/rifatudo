import fs from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'

// Tipos MIME de imagem permitidos e suas respectivas extensões
const EXTENSOES_PERMITIDAS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

// Tamanho máximo aceito por imagem (4 MB)
const TAMANHO_MAXIMO_BYTES = 4 * 1024 * 1024

export interface UploadImagemInput {
  mimeType: string
  dataBase64: string
  pasta: 'prizes' | 'receipts'
}

export interface UploadImagemResultado {
  url: string
  tamanhoBytes: number
}

/**
 * Salva uma imagem enviada em base64 no storage local (public/uploads/).
 * Camada isolada para facilitar troca futura por S3, Cloudflare R2 ou Vercel Blob em produção.
 */
export async function salvarImagemLocal({
  mimeType,
  dataBase64,
  pasta,
}: UploadImagemInput): Promise<UploadImagemResultado> {
  const extensao = EXTENSOES_PERMITIDAS[mimeType.toLowerCase()]
  if (!extensao) {
    throw new Error('Formato de imagem não suportado. Use PNG, JPG ou WEBP.')
  }

  // Remove eventual prefixo data:image/...;base64, caso tenha sido enviado
  const base64Limpo = dataBase64.includes(',')
    ? dataBase64.split(',')[1]
    : dataBase64

  const buffer = Buffer.from(base64Limpo, 'base64')
  if (!buffer.length || buffer.length > TAMANHO_MAXIMO_BYTES) {
    throw new Error('A imagem deve ter no máximo 4 MB.')
  }

  const diretorioDestino = path.join(process.cwd(), 'public', 'uploads', pasta)
  await fs.mkdir(diretorioDestino, { recursive: true })

  const nomeArquivo = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${extensao}`
  const caminhoCompleto = path.join(diretorioDestino, nomeArquivo)

  await fs.writeFile(caminhoCompleto, buffer)

  return {
    url: `/uploads/${pasta}/${nomeArquivo}`,
    tamanhoBytes: buffer.length,
  }
}
