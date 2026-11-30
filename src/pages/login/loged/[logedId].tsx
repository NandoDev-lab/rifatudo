import type { GetServerSideProps } from 'next'

/**
 * Rota legada substituída pelo painel protegido /dashboard com autenticação real.
 */
export default function LegacyDashboardRedirect() {
  return null
}

export const getServerSideProps: GetServerSideProps = async () => {
  return {
    redirect: {
      destination: '/dashboard',
      permanent: true,
    },
  }
}
