import style from '../../styles/premio.module.css'

export default function Object(){
    return (
       <div className={style.object}>
            <label htmlFor="foto_premio" tabIndex={0}>Selecione a imagem do premio
                <input type="file" name="premio" id="foto_premio" accept="image/png, image/jpg" />
                <span></span>
            </label>
       </div>
    )
}