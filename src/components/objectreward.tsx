import { ChangeEvent, useEffect, useState } from 'react'
import style from '@/styles/premio.module.css'

/**
 * Campo para seleção e pré-visualização local da foto de um prêmio físico (objeto).
 * O envio definitivo para storage será integrado na Fase 2.
 */
export default function ObjectReward() {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [nomeArquivo, setNomeArquivo] = useState<string>('')

  // Libera o objeto temporário da memória sempre que a pré-visualização mudar ou o componente desmontar
  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl)
      }
    }
  }, [previewUrl])

  // Cria a pré-visualização segura a partir do arquivo selecionado pelo usuário
  const handleFileSelection = (event: ChangeEvent<HTMLInputElement>) => {
    const arquivo = event.target.files?.[0]
    if (!arquivo) {
      setPreviewUrl(null)
      setNomeArquivo('')
      return
    }

    const urlTemporaria = URL.createObjectURL(arquivo)
    setPreviewUrl(urlTemporaria)
    setNomeArquivo(arquivo.name)
  }

  return (
    <div className={style.object}>
      <label id="nomeImagem" htmlFor="foto_premio">
        Selecione a imagem do prêmio
      </label>

      <input
        type="file"
        id="foto_premio"
        accept="image/*"
        onChange={handleFileSelection}
      />

      {nomeArquivo && <small>Arquivo selecionado: {nomeArquivo}</small>}

      {previewUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          className={style.premio}
          src={previewUrl}
          alt="Pré-visualização do prêmio"
        />
      )}
    </div>
  )
}
