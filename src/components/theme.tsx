import Image from 'next/image'
import style from '@/styles/Themescaroussel.module.css'

// Lista de temas visuais disponíveis para o fundo da página pública da rifa
export const TEMAS_DISPONIVEIS = [
  { id: 'azulDegrade', nome: 'Azul Degradê', imagem: '/images/azulDegrade.jpg' },
  { id: 'nuvensRosa', nome: 'Nuvens Rosa', imagem: '/images/nuvensRosa.png' },
  { id: 'purpleWhite', nome: 'Roxo e Branco', imagem: '/images/purpleWhite.jpg' },
  { id: 'roxoEscuro', nome: 'Roxo Escuro', imagem: '/images/roxoEscuro.jpg' },
  { id: 'grey', nome: 'Cinza Moderno', imagem: '/images/grey.jpg' },
  { id: 'abstratoverde', nome: 'Abstrato Verde', imagem: '/images/abstratoverde.jpg' },
]

interface ThemeProps {
  temaSelecionado: string
  onSelecionarTema: (temaId: string) => void
}

/**
 * Galeria visual em cards para seleção do tema de fundo da rifa.
 */
export default function Theme({ temaSelecionado, onSelecionarTema }: ThemeProps) {
  return (
    <div className={style.wrapper}>
      <div className={style.header}>
        <h2>Escolha o tema de fundo</h2>
        <p>
          O tema selecionado define a aparência da página que seus participantes verão ao acessar a rifa.
        </p>
      </div>

      <ul className={style.grid}>
        {TEMAS_DISPONIVEIS.map((tema) => {
          const selecionado = temaSelecionado === tema.id

          return (
            <li
              key={tema.id}
              className={`${style.card} ${selecionado ? style.cardSelected : ''}`}
              onClick={() => onSelecionarTema(tema.id)}
            >
              <div className={style.imageBox}>
                <Image
                  src={tema.imagem}
                  alt={`Tema ${tema.nome}`}
                  width={360}
                  height={225}
                />
                {selecionado && <span className={style.selectedPill}>Selecionado</span>}
              </div>

              <div className={style.cardFooter}>
                <label htmlFor={`tema-${tema.id}`} className={style.themeName}>
                  {tema.nome}
                </label>
                <input
                  type="radio"
                  id={`tema-${tema.id}`}
                  name="slide"
                  value={tema.id}
                  checked={selecionado}
                  onChange={() => onSelecionarTema(tema.id)}
                  className={style.radioInput}
                />
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
