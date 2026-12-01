import style from '@/styles/dados.module.css'
import { TEMAS_DISPONIVEIS } from '@/components/theme'
import { extrairNomesUnicos } from '@/components/config'
import type { RascunhoRifa } from '@/components/menu'

interface DadosProps {
  rascunho: RascunhoRifa
  onAtualizar: (parcial: Partial<RascunhoRifa>) => void
}

// Opções oficiais de cartela numérica: de 10 em 10 até o máximo de 100 números
const OPCOES_COTAS_NUMERICAS = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100]

/**
 * Etapa final do criador de rifas: título, descrição, preço/quantidade de cotas,
 * visibilidade (pública ou privada) e modalidade de pagamento (Pix manual/automático).
 */
export default function Dados({ rascunho, onAtualizar }: DadosProps) {
  const temaAtual =
    TEMAS_DISPONIVEIS.find((t) => t.id === rascunho.temaId)?.nome || rascunho.temaId

  const totalNomes = extrairNomesUnicos(rascunho.nomesPersonalizados).length
  const totalNumerico = Number(rascunho.quantidadeCotas) || 10
  const totalAtual = rascunho.tipoCartela === 'nomes' ? totalNomes : totalNumerico
  const taxaExpansaoEstimada =
    totalAtual > 10 ? Math.ceil((totalAtual - 10) / 10) * 5 : 0

  const resumoPremio =
    rascunho.tipoPremio === 'dinheiro'
      ? `Dinheiro (${rascunho.valorPremioDinheiro ? `R$ ${rascunho.valorPremioDinheiro}` : 'valor a definir'})`
      : `Objeto (${rascunho.nomePremioObjeto || 'nome a definir'})`

  return (
    <div className={style.wrapper}>
      <div className={style.header}>
        <h2>Dados da rifa e publicação</h2>
        <p>
          Complete as informações principais, defina se a rifa aparecerá na vitrine pública e escolha como receber via Pix.
        </p>
      </div>

      <div className={style.formGrid}>
        <div className={`${style.field} ${style.fullWidth}`}>
          <label htmlFor="titulo_rifa">Título da rifa</label>
          <input
            id="titulo_rifa"
            type="text"
            className={style.input}
            value={rascunho.titulo}
            onChange={(e) => onAtualizar({ titulo: e.target.value })}
            placeholder="Ex.: Chá Rifa da Helena, Rifa Solidária de Formatura..."
          />
        </div>

        <div className={`${style.field} ${style.fullWidth}`}>
          <label htmlFor="descricao_rifa">Descrição</label>
          <textarea
            id="descricao_rifa"
            className={style.textarea}
            value={rascunho.descricao}
            onChange={(e) => onAtualizar({ descricao: e.target.value })}
            placeholder="Conte o objetivo da arrecadação e os detalhes importantes para quem for participar."
          />
        </div>

        <div className={style.field}>
          <label htmlFor="preco_cota">Valor por cota (R$)</label>
          <input
            id="preco_cota"
            type="text"
            className={style.input}
            value={rascunho.precoCota}
            onChange={(e) => onAtualizar({ precoCota: e.target.value })}
            placeholder="Ex.: 10,00"
          />
        </div>

        <div className={style.field}>
          <label htmlFor="qtd_cotas">
            {rascunho.tipoCartela === 'nomes'
              ? 'Quantidade de cotas (pelos nomes cadastrados — máx. 100)'
              : 'Quantidade de cotas (de 10 em 10, máx. 100)'}
          </label>
          {rascunho.tipoCartela === 'nomes' ? (
            <input
              id="qtd_cotas"
              type="text"
              className={style.input}
              value={`${totalNomes} nomes configurados na etapa 02`}
              readOnly
            />
          ) : (
            <select
              id="qtd_cotas"
              className={style.input}
              value={
                OPCOES_COTAS_NUMERICAS.includes(totalNumerico)
                  ? String(totalNumerico)
                  : '10'
              }
              onChange={(e) => onAtualizar({ quantidadeCotas: e.target.value })}
            >
              {OPCOES_COTAS_NUMERICAS.map((qtd) => {
                const taxa = qtd <= 10 ? 0 : ((qtd - 10) / 10) * 5
                return (
                  <option key={qtd} value={String(qtd)}>
                    {qtd === 10
                      ? '10 números — Grátis (rifas ilimitadas)'
                      : `${qtd} números — +R$ ${taxa
                          .toFixed(2)
                          .replace('.', ',')} avulso (ou Grátis no Pro)`}
                  </option>
                )
              })}
            </select>
          )}
        </div>

        {/* Seletor de descoberta: vitrine pública vs link privado */}
        <div className={`${style.field} ${style.fullWidth}`}>
          <label>Visibilidade da rifa</label>
          <div className={style.optionGrid}>
            <button
              type="button"
              className={`${style.optionCard} ${
                rascunho.visibilidade === 'PUBLICA' ? style.optionCardActive : ''
              }`}
              onClick={() => onAtualizar({ visibilidade: 'PUBLICA' })}
            >
              <strong>Pública (Vitrine + Link)</strong>
              <span>Aparece na página de exploração do RifaTudo e pode ser compartilhada por link.</span>
            </button>

            <button
              type="button"
              className={`${style.optionCard} ${
                rascunho.visibilidade === 'PRIVADA' ? style.optionCardActive : ''
              }`}
              onClick={() => onAtualizar({ visibilidade: 'PRIVADA' })}
            >
              <strong>Privada (Somente por Link)</strong>
              <span>Não aparece na vitrine pública; apenas quem receber o link consegue acessar.</span>
            </button>
          </div>
        </div>

        {/* Seletor de pagamentos híbridos */}
        <div className={`${style.field} ${style.fullWidth}`}>
          <label>Forma de recebimento via Pix</label>
          <div className={style.optionGridThree}>
            <button
              type="button"
              className={`${style.optionCard} ${
                rascunho.modoPagamento === 'MANUAL' ? style.optionCardActive : ''
              }`}
              onClick={() => onAtualizar({ modoPagamento: 'MANUAL' })}
            >
              <strong>Pix Manual</strong>
              <span>Participante envia comprovante e você aprova no painel.</span>
            </button>

            <button
              type="button"
              className={`${style.optionCard} ${
                rascunho.modoPagamento === 'AUTOMATICO' ? style.optionCardActive : ''
              }`}
              onClick={() => onAtualizar({ modoPagamento: 'AUTOMATICO' })}
            >
              <strong>Pix Automático</strong>
              <span>QR Code com baixa automática imediata na cartela.</span>
            </button>

            <button
              type="button"
              className={`${style.optionCard} ${
                rascunho.modoPagamento === 'AMBOS' ? style.optionCardActive : ''
              }`}
              onClick={() => onAtualizar({ modoPagamento: 'AMBOS' })}
            >
              <strong>Ambos (Híbrido)</strong>
              <span>Oferece Pix automático e opção manual com comprovante.</span>
            </button>
          </div>
        </div>

        {(rascunho.modoPagamento === 'MANUAL' || rascunho.modoPagamento === 'AMBOS') && (
          <div className={`${style.field} ${style.fullWidth}`}>
            <label htmlFor="chave_pix">Sua chave Pix (obrigatória para publicação manual)</label>
            <input
              id="chave_pix"
              type="text"
              className={style.input}
              value={rascunho.chavePix}
              onChange={(e) => onAtualizar({ chavePix: e.target.value })}
              placeholder="CPF, e-mail, telefone ou chave aleatória"
            />
          </div>
        )}
      </div>

      {/* Resumo visual das escolhas feitas nas 4 etapas */}
      <div className={style.summaryBox}>
        <h3>Resumo pronto para salvar no banco</h3>
        <div className={style.summaryChips}>
          <span className={style.chip}>Tema: {temaAtual}</span>
          <span className={style.chip}>
            Cartela:{' '}
            {rascunho.tipoCartela === 'numeros'
              ? `${rascunho.quantidadeCotas || 0} números`
              : `${totalNomes} nomes`}
          </span>
          <span className={style.chip}>Prêmio: {resumoPremio}</span>
          <span className={style.chip}>
            Visibilidade: {rascunho.visibilidade === 'PUBLICA' ? 'Pública' : 'Privada'}
          </span>
          <span className={style.chip}>
            Pagamento:{' '}
            {rascunho.modoPagamento === 'AMBOS'
              ? 'Pix Manual + Automático'
              : rascunho.modoPagamento === 'AUTOMATICO'
              ? 'Pix Automático'
              : 'Pix Manual'}
          </span>
        </div>
        <p className={style.note}>
          {taxaExpansaoEstimada === 0 ? (
            <>
              Esta cartela tem <strong>até 10 cotas</strong> e pode ser{' '}
              <strong>publicada gratuitamente</strong> agora (você pode criar quantas rifas quiser e adicionar +10 cotas depois no painel, até o máximo de 100).
            </>
          ) : (
            <>
              Cartela com <strong>{totalAtual} cotas</strong>: as 10 primeiras são grátis; no plano gratuito a publicação custa{' '}
              <strong>
                R$ {taxaExpansaoEstimada.toFixed(2).replace('.', ',')}
              </strong>{' '}
              (R$ 5,00 por bloco de +10 cotas) ou sai <strong>grátis no Plano Pro</strong>.
            </>
          )}
        </p>
      </div>
    </div>
  )
}
