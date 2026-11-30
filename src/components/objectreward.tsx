import { ChangeEvent } from 'react'
import style from '@/styles/premio.module.css'
import type { RascunhoRifa } from '@/components/menu'

interface ObjectRewardProps {
  nomeObjeto: string
  previewUrl: string | null
  nomeArquivo: string
  onAtualizar: (parcial: Partial<RascunhoRifa>) => void
}

/**
 * Subformulário para descrever e selecionar a foto de um prêmio físico (objeto).
 * Gera pré-visualização imediata no navegador; o upload persistente entra na Fase 2.
 */
export default function ObjectReward({
  nomeObjeto,
  previewUrl,
  nomeArquivo,
  onAtualizar,
}: ObjectRewardProps) {
  // Atualiza a pré-visualização da imagem e libera a URL anterior da memória
  const handleFileSelection = (event: ChangeEvent<HTMLInputElement>) => {
    const arquivo = event.target.files?.[0]
    if (!arquivo) return

    if (previewUrl) {
      URL.revokeObjectURL(previewUrl)
    }

    const novaUrl = URL.createObjectURL(arquivo)
    onAtualizar({
      imagemPremioUrl: novaUrl,
      imagemPremioNome: arquivo.name,
    })
  }

  // Remove a imagem selecionada e limpa a URL temporária
  const handleRemoverImagem = () => {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl)
    }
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
            <strong>Clique para escolher uma imagem do computador</strong>
            <span>Formatos aceitos: PNG, JPG ou WEBP</span>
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
              <strong>{nomeArquivo}</strong>
              <span className={style.helperText}>Pré-visualização pronta para a página da rifa</span>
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

        <input
          type="file"
          id="foto_premio"
          accept="image/*"
          className={style.hiddenInput}
          onChange={handleFileSelection}
        />
      </div>
    </div>
  )
}
