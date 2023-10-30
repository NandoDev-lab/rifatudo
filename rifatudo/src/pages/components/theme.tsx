import style from '../../styles/Themescaroussel.module.css'

export default function Theme() {
    return (
        <div className={style.carroussel_container}>
            <ul>
                <li>
                    <input type="radio" id="slide1" name="slide"  />
                    <img src="/images/azulDegrade.jpg" alt="" />
                    </li>
                <li>
                    <input type="radio" id="slide2" name="slide" />
                    <img src="/images/nuvensRosa.png" alt="" />
                    </li>
                <li><input type="radio" id="slide3" name="slide" />
                    <img src="/images/purpleWhite.jpg" alt="" />
                    </li>
                <li> <input type="radio" id="slide4" name="slide" />
                    <img src="/images/roxoEscuro.jpg" alt="" />
                    </li>
                <li><input type="radio" id="slide5" name="slide" />
                    <img src="/images/grey.jpg" alt="" />
                    </li>
                <li><input type="radio" id="slide6" name="slide" />
                    <img src="/images/abstratoverde.jpg" alt="" />
                    </li>
            </ul>
        </div>
    )
}