import Image from 'next/image'
import { Inter } from 'next/font/google'
import Navbar from './components/navbar'
import Layout from './components/layout'

const inter = Inter({ subsets: ['latin'] })

export default function Home() {
  return (
    <>
      <Layout/>
    </>
  )
}
