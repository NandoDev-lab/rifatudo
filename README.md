# RifaTudo — Plataforma de Rifas e Sorteios Virtuais

Plataforma web completa para criação, personalização, venda de cotas via Pix e sorteio auditado de rifas virtuais (cartelas de números ou nomes).

## Principais Funcionalidades

* **Autenticação real (Auth.js + PostgreSQL):** cadastro, login seguro com hash `bcryptjs`, sessão JWT e proteção de rotas no servidor (`/dashboard`, `/dashboard/nova-rifa`, `/dashboard/rifas/[id]`).
* **Criador de Rifas em 4 etapas:** temas visuais prontos, **Cartela de Números** ou **Cartela de Nomes**, prêmio em **dinheiro** ou **objeto com upload de foto**, regras opcionais, visibilidade **Pública** (Vitrine `/rifas`) ou **Privada** (link direto `/r/[slug]`).
* **Pré-compra concorrente de 5 minutos:** usuários cadastrados ou visitantes podem clicar em qualquer cota disponível ou em pré-compra; múltiplos interessados podem disputar a mesma cota e **quem concluir o pagamento primeiro fica definitivamente no slot**. Pré-compras não pagas expiram automaticamente após 5 minutos.
* **Pagamentos híbridos via Pix:**
  * **Pix Automático:** QR Code escaneável + Pix Copia-e-Cola (BR Code EMV com CRC16) + webhook idempotente (`/api/webhooks/pix`), com simulador local pronto para plugar Mercado Pago, Asaas ou Efí em produção.
  * **Pix Manual:** QR Code gerado a partir da chave Pix do criador + upload de comprovante + aprovação/recusa pelo organizador no painel.
* **Comunicação por E-mail (SMTP / Mailpit):** envio imediato na confirmação da compra da cota, agendamento automático de lembrete para a data prevista do sorteio (`/api/cron/notifications`) e envio do resultado oficial após o sorteio.
* **Sorteador Automático Animado & Auditoria:** sorteio criptográfico no servidor (`crypto.randomInt`) apenas entre cotas pagas, assinatura imutável **SHA-256**, animação de roleta + confetes e certificado público em `/r/[slug]`.

## Stack Tecnológica

* **Frontend & API:** Next.js 15 (Pages Router), React 19, TypeScript (`strict`), CSS Modules
* **Banco de Dados & ORM:** PostgreSQL 16 (Docker local / nuvem em produção) + Prisma 6
* **Autenticação & Validação:** NextAuth / Auth.js, `bcryptjs`, `zod`
* **Pix & E-mail:** `qrcode` (BR Code EMV + PNG Data URL), `nodemailer` + Mailpit local

## Como Rodar Localmente

1. **Copie as variáveis de ambiente:**
   ```bash
   cp .env.example .env
   ```
2. **Suba o PostgreSQL 16 e o Mailpit no Docker:**
   ```bash
   docker compose up -d
   ```
3. **Instale as dependências e aplique as migrations:**
   ```bash
   npm install
   npx prisma migrate dev
   ```
4. **Inicie o servidor de desenvolvimento:**
   ```bash
   npm run dev
   ```
5. **Acesse localmente:**
   * Aplicação: `http://localhost:3000`
   * Caixa de entrada local de e-mails (Mailpit): `http://localhost:8025`

## Scripts Úteis

* `npm run dev` — inicia o servidor de desenvolvimento
* `npm run typecheck` — validação de tipos TypeScript (`tsc --noEmit`)
* `npm run lint` — análise estática ESLint
* `npm run build` — build de produção Next.js
* `npm run db:up` / `npm run db:down` — sobe/para PostgreSQL e Mailpit no Docker
* `npm run db:migrate` / `npm run db:studio` — migrations e visualizador do banco

## Preparação para Produção

Todas as integrações externas são controladas via `.env`:
* `DATABASE_URL` → PostgreSQL gerenciado (Neon, Supabase, Railway, Render etc.)
* `NEXTAUTH_URL` e `NEXTAUTH_SECRET` → domínio HTTPS e chave secreta de 32+ bytes
* `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` → provedor SMTP real (Resend, Brevo, SendGrid, AWS SES)
* `PIX_GATEWAY_PROVIDER` e `PIX_WEBHOOK_SECRET` → provedor Pix de produção e segredo do webhook
* `CRON_SECRET` → segredo para agendar `POST /api/cron/notifications` (ex.: Vercel Cron)
