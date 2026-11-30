import type { NextApiRequest, NextApiResponse } from 'next'

type HealthData = {
  status: string
  service: string
}

/**
 * Endpoint simples de healthcheck da aplicação.
 */
export default function handler(
  _req: NextApiRequest,
  res: NextApiResponse<HealthData>
) {
  res.status(200).json({ status: 'ok', service: 'rifatudo' })
}
