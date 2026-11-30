import type { GetServerSideProps } from 'next'

/**
 * Rota legada mantida apenas para redirecionar para a nova página /login.
 */
export default function LegacyLoginRedirect() {
  return null
}

export const getServerSideProps: GetServerSideProps = async () => {
  return {
    redirect: {
      destination: '/login',
      permanent: true,
    },
  }
}
