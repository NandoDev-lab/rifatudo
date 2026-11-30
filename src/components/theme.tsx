import { useState } from 'react'
import Image from 'next/image'
import style from '@/styles/Themescaroussel.module.css'

// Lista de temas visuais disponíveis para o fundo da página da rifa
const TEMAS_DISPONIVEIS = [
  { id: 'azulDegrade', nome: 'Azul Degradê', imagem: '/images/azulDegrade.jpg' },
  { id: 'nuvensRosa', nome: 'Nuvens Rosa', imagem: '/images/nuvensRosa.png' },
  { id: 'purpleWhite', nome: 'Roxo e Branco', imagem: '/images/purpleWhite.jpg' },
  { id: 'roxoEscuro', nome: 'Roxo Escuro', imagem: '/images/roxoEscuro.jpg' },
  { id: 'grey', nome: 'Cinza Moderno', imagem: '/images/grey.jpg' },
  { id: 'abstratoverde', nome: 'Abstrato Verde', imagem: '/images/abstratoverde.jpg' },
]

/**
 * Galeria de seleção do tema de fundo da rifa.
 */
export default function Theme() {
  const [temaSelecionado, setTemaSelecionado] = useState<string>(TEMAS_DISPONIVEIS[0].id)

  return (
    <div className={style.carroussel_container}>
      <ul>
        {TEMAS_DISPONIVEIS.map((tema) => (
          <li key={tema.id}>
            <input
              type="radio"
              id={`tema-${tema.id}`}
              name="slide"
              value={tema.id}
              checked={temaSelecionado === tema.id}
              onChange={() => setTemaSelecionado(tema.id)}
              aria-label={`Selecionar tema ${tema.nome}`}
            />
            <Image
              src={tema.imagem}
              alt={`Tema ${tema.nome}`}
              width={220}
              height={260}
            />
          </li>
        ))}
      </ul>
    </div>
  )
}
