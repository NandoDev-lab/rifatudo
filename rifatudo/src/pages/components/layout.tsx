import Navbar from "./navbar";
import Main from "./main";


export default function Layout({ children }: any) {
    return (
        <>
            <Navbar />
            <div>

                <Main />
                {children}
            </div>
        </>
    )
}