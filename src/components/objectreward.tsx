import { ChangeEvent, useState } from 'react'
import style from '@/styles/premio.module.css'
import type { RascunhoRifa } from '@/components/menu'

interface ObjectRewardProps {
  nomeObjeto: string
  previewUrl: string | null
  nomeArquivo: string
  onAtualizar: (parcial: Partial<RascunhoRifa>) => void
}

/**
 * Subformulário para descrever e enviar a foto de um prêmio físico (objeto).
 * Faz upload real para POST /api/uploads/prize e persiste a URL retornada no rascunho.
 */
export default function ObjectReward({
  nomeObjeto,
  previewUrl,
  nomeArquivo,
  onAtualizar,
}: ObjectRewardProps) {
  const [enviando, setEnviando] = useState(false)
  const [erroUpload, setErroUpload] = useState('')

  // Converte o arquivo selecionado em base64 e envia para o endpoint autenticado de upload
  const handleFileSelection = async (event: ChangeEvent<HTMLInputElement>) => {
    const arquivo = event.target.files?.[0]
    if (!arquivo) return

    setErroUpload('')
    if (arquivo.size > 4 * 1024 * 1024) {
      setErroUpload('A imagem deve ter no máximo 4 MB.')
      return
    }

    setEnviando(true)
    try {
      const dataBase64 = await new Promise<string>((resolve, reject) => {
        const leitor = new FileReader()
        leitor.onload = () => resolve(String(leitor.result || ''))
        leitor.onerror = () => reject(new Error('Falha ao ler arquivo local.'))
        leitor.readAsDataURL(arquivo)
      })

      const resposta = await fetch('/api/uploads/prize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mimeType: arquivo.type,
          dataBase64,
        }),
      })

      const dados = (await resposta.json()) as { url?: string; error?: string }
      if (!resposta.ok || !dados.url) {
        setErroUpload(dados.error || 'Não foi possível enviar a imagem.')
        return
      }

      onAtualizar({
        imagemPremioUrl: dados.url,
        imagemPremioNome: arquivo.name,
      })
    } catch {
      setErroUpload('Erro de conexão ao enviar a imagem do prêmio.')
    } finally {
      setEnviando(false)
      event.target.value = ''
    }
  }

  // Limpa a imagem selecionada do rascunho atual
  const handleRemoverImagem = () => {
    setErroUpload('')
    onAtualizar({
      imagemPremioUrl: null,
      imagemPremioNome: '',
    })
  }

  return (
    <div className={style.object}>
      <div className={style.objectField}>
        <label htmlFor="nome_objeto">Nome do prêmio</label>
        <input
          id="nome_objeto"
          type="text"
          className={style.textInput}
          value={nomeObjeto}
          onChange={(e) => onAtualizar({ nomePremioObjeto: e.target.value })}
          placeholder="Ex.: iPhone 16 Pro, Bicicleta Aro 29, Cesta Especial..."
        />
      </div>

      <div className={style.objectField}>
        <label htmlFor="foto_premio">Foto do prêmio</label>

        {!previewUrl ? (
          <label htmlFor="foto_premio" className={style.dropzone}>
            <strong>
              {enviando
                ? 'Enviando imagem para o servidor...'
                : 'Clique para escolher uma imagem do computador'}
            </strong>
            <span>Formatos aceitos: PNG, JPG ou WEBP (até 4 MB)</span>
          </label>
        ) : (
          <div className={style.previewCard}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              className={style.premio}
              src={previewUrl}
              alt="Pré-visualização do prêmio"
            />
            <div className={style.previewMeta}>
              <strong>{nomeArquivo || 'Imagem do prêmio'}</strong>
              <span className={style.helperText}>
                Imagem salva no servidor e pronta para publicação
              </span>
              <button
                type="button"
                className={style.removeBtn}
                onClick={handleRemoverImagem}
              >
                Remover imagem
              </button>
            </div>
          </div>
        )}

        {erroUpload && (
          <p className={style.helperText} style={{ color: 'var(--danger-text)', fontWeight: 600 }}>
            {erroUpload}
          </p>
        )}

        <input
          type="file"
          id="foto_premio"
          accept="image/png,image/jpeg,image/webp"
          className={style.hiddenInput}
          onChange={handleFileSelection}
          disabled={enviando}
        />
      </div>
    </div>
  )
}
