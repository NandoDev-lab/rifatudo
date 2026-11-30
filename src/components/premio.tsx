import { ChangeEvent, useState } from 'react'
import ObjectReward from '@/components/objectreward'
import Cash from '@/components/cashreward'
import style from '@/styles/premio.module.css'

// Tipos de premiação aceitos na rifa
type TipoPremio = '' | 'dinheiro' | 'objeto'

/**
 * Componente responsável por selecionar o tipo de prêmio (dinheiro ou objeto)
 * e exibir o formulário correspondente.
 */
export default function Premio() {
  const [selected, setSelected] = useState<TipoPremio>('')

  const handleSelection = (event: ChangeEvent<HTMLSelectElement>) => {
    setSelected(event.target.value as TipoPremio)
  }

  // Renderiza o subformulário específico conforme o tipo de prêmio escolhido
  const chosenRender = (tipo: TipoPremio) => {
    if (tipo === 'objeto') {
      return <ObjectReward />
    }
    if (tipo === 'dinheiro') {
      return <Cash />
    }
    return null
  }

  return (
    <div className={style.reward}>
      <label htmlFor="premio">Selecione o tipo de Prêmio</label>
      <select
        onChange={handleSelection}
        value={selected}
        name="premio"
        id="premio"
      >
        <option value="">Selecione...</option>
        <option value="dinheiro">Prêmio em Dinheiro</option>
        <option value="objeto">Prêmio de Objetos</option>
      </select>

      <div>{chosenRender(selected)}</div>
    </div>
  )
}
