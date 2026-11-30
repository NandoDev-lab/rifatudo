import { MouseEvent, useState } from 'react'
import Image from 'next/image'
import style from '@/styles/menu.module.css'
import Theme from '@/components/theme'
import Config from '@/components/config'
import Premio from '@/components/premio'
import Dados from '@/components/dados'

// Abas disponíveis no menu de criação/configuração da rifa
type AbaMenu = '' | 'tema' | 'config' | 'premio' | 'dados'

/**
 * Menu de navegação entre as etapas de configuração da rifa no painel.
 */
export default function Menu() {
  const [selection, setSelection] = useState<AbaMenu>('tema')

  // Usa currentTarget para garantir leitura correta do valor mesmo clicando no ícone interno
  const handleSelection = (event: MouseEvent<HTMLButtonElement>) => {
    const valor = event.currentTarget.value as AbaMenu
    setSelection(valor)
  }

  // Renderiza o conteúdo correspondente à aba selecionada
  const renderChosen = (abaAtual: AbaMenu) => {
    switch (abaAtual) {
      case 'tema':
        return <Theme />
      case 'config':
        return <Config />
      case 'premio':
        return <Premio />
      case 'dados':
        return <Dados />
      default:
        return null
    }
  }

  return (
    <>
      <div className={style.menu}>
        <button type="button" onClick={handleSelection} value="tema">
          <Image src="/images/temaicon.png" width={25} height={25} alt="Ícone de tema" />
          Tema de Fundo
        </button>

        <button type="button" onClick={handleSelection} value="config">
          <Image src="/images/configuracao.png" width={25} height={25} alt="Ícone de configurações" />
          Configurações
        </button>

        <button type="button" onClick={handleSelection} value="premio">
          <Image src="/images/premioicon.png" width={25} height={25} alt="Ícone de prêmios" />
          Prêmios
        </button>

        <button type="button" onClick={handleSelection} value="dados">
          <Image src="/images/dadosicon.png" width={25} height={25} alt="Ícone de dados da rifa" />
          Dados da Rifa
        </button>
      </div>

      {renderChosen(selection)}
    </>
  )
}
