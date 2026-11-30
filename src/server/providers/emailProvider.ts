import nodemailer from 'nodemailer'

export interface EnviarEmailInput {
  to: string
  subject: string
  html: string
}

// Cria o transporter SMTP reutilizável configurado via variáveis de ambiente
function criarTransporter() {
  const host = process.env.SMTP_HOST || 'localhost'
  const port = Number(process.env.SMTP_PORT || '1025')
  const secure = process.env.SMTP_SECURE === 'true'
  const user = process.env.SMTP_USER || ''
  const pass = process.env.SMTP_PASS || ''

  return nodemailer.createTransport({
    host,
    port,
    secure,
    ...(user && pass ? { auth: { user, pass } } : {}),
  })
}

/**
 * Envia um e-mail transacional via SMTP (Mailpit em dev local ou provedor real em produção).
 */
export async function enviarEmailSmtp({
  to,
  subject,
  html,
}: EnviarEmailInput): Promise<void> {
  const transporter = criarTransporter()
  const from = process.env.SMTP_FROM || 'RifaTudo <no-reply@rifatudo.local>'

  await transporter.sendMail({
    from,
    to,
    subject,
    html,
  })
}

/**
 * Envolve o conteúdo do e-mail em um template HTML responsivo com a identidade RifaTudo.
 */
export function montarLayoutEmailHtml({
  titulo,
  subtitulo,
  corpoHtml,
  botaoTexto,
  botaoUrl,
}: {
  titulo: string
  subtitulo: string
  corpoHtml: string
  botaoTexto?: string
  botaoUrl?: string
}): string {
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${titulo}</title>
</head>
<body style="margin:0;padding:24px;background-color:#f7f6fc;font-family:Arial,Helvetica,sans-serif;color:#1a1333;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:18px;overflow:hidden;border:1px solid #e6e1f5;">
    <tr>
      <td style="padding:28px 28px 24px;background:linear-gradient(135deg,#2e1065 0%,#6d28d9 100%);color:#ffffff;">
        <div style="font-size:20px;font-weight:800;letter-spacing:-0.02em;">
          Rifa<span style="color:#fbbf24;">Tudo</span>
        </div>
        <h1 style="margin:14px 0 6px;font-size:22px;line-height:1.25;">${titulo}</h1>
        <p style="margin:0;font-size:14px;color:rgba(255,255,255,0.86);">${subtitulo}</p>
      </td>
    </tr>
    <tr>
      <td style="padding:26px 28px;font-size:15px;line-height:1.6;color:#4c4566;">
        ${corpoHtml}
        ${
          botaoTexto && botaoUrl
            ? `<div style="margin-top:24px;text-align:center;">
                 <a href="${botaoUrl}" style="display:inline-block;padding:12px 24px;background:#7c3aed;color:#ffffff;text-decoration:none;border-radius:999px;font-weight:700;font-size:14px;">
                   ${botaoTexto}
                 </a>
               </div>`
            : ''
        }
      </td>
    </tr>
    <tr>
      <td style="padding:16px 28px;background:#f7f6fc;border-top:1px solid #e6e1f5;font-size:12px;color:#766f91;text-align:center;">
        Enviado automaticamente pela plataforma RifaTudo. Guarde este e-mail como comprovante.
      </td>
    </tr>
  </table>
</body>
</html>`
}
