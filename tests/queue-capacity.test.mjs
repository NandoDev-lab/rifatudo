/**
 * Suíte automatizada de testes — Fila Inteligente e Controle de Capacidade (RifaTudo)
 *
 * Cobre todos os cenários exigidos:
 * 1. Navegação pública livre (sem fila para visitar cartela/vitrine)
 * 2. Acesso administrativo protegido (403 para usuário comum, 200 para ADMIN)
 * 3. Limite individual por rifa isolado (Rifa A cheia não afeta Rifa B)
 * 4. Ordem estrita FIFO na fila + liberação por cancelamento
 * 5. Reentrada na mesma sessão (F5 / cliques repetidos não duplicam posição)
 * 6. Consumo de token de uso único + proteção contra requisições duplicadas em paralelo
 * 7. Liberação imediata da vaga ao concluir pré-compra (não fica presa nos 5 min)
 * 8. Recuperação após falha na criação da pré-compra (vaga liberada automaticamente)
 * 9. Expiração automática por TTL de vaga abandonada + promoção do próximo
 * 10. Limite global de segurança entre múltiplas rifas simultâneas
 * 11. Concorrência paralela real (20 compradores simultâneos -> zero vagas/posições duplicadas)
 * 12. Integridade da pré-compra concorrente + pagamento ("quem paga primeiro leva")
 * 13. Otimização de leitura da cartela sob rajada paralela (60 GET /board simultâneos)
 *
 * Execução: npm run test:capacity (com o servidor Next.js ativo em http://localhost:3000)
 */

import { PrismaClient } from '@prisma/client'

const BASE = process.env.TEST_BASE_URL || 'http://localhost:3000'
const prisma = new PrismaClient()

function assert(cond, msg) {
  if (!cond) {
    throw new Error(`FALHA NO TESTE: ${msg}`)
  }
}

class CookieJar {
  constructor() {
    this.cookies = new Map()
  }
  storeFrom(res) {
    const setCookies =
      typeof res.headers.getSetCookie === 'function'
        ? res.headers.getSetCookie()
        : []
    for (const raw of setCookies) {
      const [pair] = raw.split(';')
      const idx = pair.indexOf('=')
      if (idx > 0) {
        const k = pair.slice(0, idx).trim()
        const v = pair.slice(idx + 1).trim()
        this.cookies.set(k, v)
      }
    }
  }
  header() {
    return Array.from(this.cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ')
  }
}

async function reqJson(jar, path, opts = {}) {
  const headers = { ...(opts.headers || {}) }
  const cookieHeader = jar.header()
  if (cookieHeader) headers.cookie = cookieHeader

  const res = await fetch(`${BASE}${path}`, {
    ...opts,
    headers,
    redirect: 'manual',
  })
  jar.storeFrom(res)

  let json = null
  try {
    json = await res.json()
  } catch {
    json = null
  }
  return { status: res.status, json, res }
}

async function registrarEFazerLogin(jar, { name, email, password }) {
  const reg = await reqJson(jar, '/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, email, password }),
  })
  assert(
    reg.status === 201,
    `Registro falhou (${reg.status}): ${JSON.stringify(reg.json)}`
  )

  const csrf = await reqJson(jar, '/api/auth/csrf')
  assert(csrf.json?.csrfToken, 'CSRF ausente')

  const form = new URLSearchParams({
    csrfToken: csrf.json.csrfToken,
    email,
    password,
    json: 'true',
  })
  const loginRes = await fetch(`${BASE}/api/auth/callback/credentials`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      cookie: jar.header(),
    },
    body: form.toString(),
    redirect: 'manual',
  })
  jar.storeFrom(loginRes)
  assert(
    loginRes.status === 200 || loginRes.status === 302,
    `Login falhou com status ${loginRes.status}`
  )
}

async function main() {
  const ts = Date.now()
  const adminEmail = `test.admin.${ts}@rifatudo.local`
  const userEmail = `test.user.${ts}@rifatudo.local`
  const password = 'SenhaForte123!'

  const adminJar = new CookieJar()
  const userJar = new CookieJar()

  // Salva configuração global original para restaurar ao fim do teste
  const configAnterior = await prisma.platformCapacityConfig.findUnique({
    where: { id: 'default' },
  })

  try {
    console.log('=== [1] Preparando contas (ADMIN e usuário comum) e 2 rifas ativas ===')
    await registrarEFazerLogin(adminJar, {
      name: 'Admin Teste Capacidade',
      email: adminEmail,
      password,
    })
    await registrarEFazerLogin(userJar, {
      name: 'Usuario Comum Teste',
      email: userEmail,
      password,
    })

    // Promove adminEmail para ADMIN diretamente no banco
    await prisma.user.update({
      where: { email: adminEmail },
      data: { role: 'ADMIN' },
    })

    // Testa proteção administrativa (403 para comum, 200 para admin)
    const capUser = await reqJson(userJar, '/api/admin/capacity')
    assert(capUser.status === 403, `Usuário comum deveria receber 403, recebeu ${capUser.status}`)
    const capAdmin = await reqJson(adminJar, '/api/admin/capacity')
    assert(capAdmin.status === 200 && capAdmin.json.dbHealthy === true, 'Admin deveria receber 200 com dbHealthy=true')

    const payloadRifaBase = {
      description: 'Rifa de teste automatizado de fila inteligente',
      themeKey: 'azulDegrade',
      boardType: 'NUMBERS',
      prizeType: 'CASH',
      prizeCashValue: '500,00',
      ticketPrice: '10,00',
      totalTickets: 10,
      visibility: 'PUBLIC',
      paymentMode: 'BOTH',
      manualPixKey: 'teste@pix.com.br',
      publishNow: true,
    }

    const rA = await reqJson(adminJar, '/api/raffles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payloadRifaBase, title: `Rifa A Capacidade ${ts}` }),
    })
    const rB = await reqJson(adminJar, '/api/raffles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payloadRifaBase, title: `Rifa B Capacidade ${ts}` }),
    })
    assert(rA.status === 201 && rB.status === 201, 'Criação das rifas A e B falhou')

    const rifaA = rA.json.raffle
    const rifaB = rB.json.raffle

    console.log('=== [2] Navegação pública livre (vitrine e cartela sem fila) ===')
    const pubBoardA = await reqJson(new CookieJar(), `/api/public/raffles/${rifaA.slug}/board`)
    assert(pubBoardA.status === 200 && pubBoardA.json.tickets.length === 10, 'Cartela pública deveria abrir livremente')

    console.log('=== [3] Limite individual por rifa (Rifa A = 2, Global = 50) + isolamento da Rifa B ===')
    const cfg1 = await reqJson(adminJar, '/api/admin/capacity/config', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        scope: 'global',
        defaultRaffleLimit: 10,
        globalMaxConcurrent: 50,
        grantTtlSeconds: 45,
        waitingTtlSeconds: 90,
      }),
    })
    assert(cfg1.status === 200, 'Config global falhou')

    const cfgRifaA = await reqJson(adminJar, '/api/admin/capacity/config', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        scope: 'raffle',
        raffleId: rifaA.id,
        maxConcurrentOps: 2,
      }),
    })
    assert(cfgRifaA.status === 200, 'Config limite Rifa A falhou')

    const buyer1 = new CookieJar()
    const buyer2 = new CookieJar()
    const buyer3 = new CookieJar()
    const buyer4 = new CookieJar()
    const buyerRifaB = new CookieJar()

    const e1 = await reqJson(buyer1, `/api/public/raffles/${rifaA.slug}/queue/enter`, { method: 'POST' })
    const e2 = await reqJson(buyer2, `/api/public/raffles/${rifaA.slug}/queue/enter`, { method: 'POST' })
    const e3 = await reqJson(buyer3, `/api/public/raffles/${rifaA.slug}/queue/enter`, { method: 'POST' })
    const e4 = await reqJson(buyer4, `/api/public/raffles/${rifaA.slug}/queue/enter`, { method: 'POST' })

    assert(e1.json.queue.status === 'ADMITTED' && e1.json.queue.queueToken, 'Buyer 1 deveria ser ADMITTED')
    assert(e2.json.queue.status === 'ADMITTED' && e2.json.queue.queueToken, 'Buyer 2 deveria ser ADMITTED')
    assert(e3.json.queue.status === 'WAITING' && e3.json.queue.position === 1, 'Buyer 3 deveria estar em WAITING #1')
    assert(e4.json.queue.status === 'WAITING' && e4.json.queue.position === 2, 'Buyer 4 deveria estar em WAITING #2')

    // Rifa B continua 100% independente e livre mesmo com Rifa A lotada!
    const eB = await reqJson(buyerRifaB, `/api/public/raffles/${rifaB.slug}/queue/enter`, { method: 'POST' })
    assert(eB.json.queue.status === 'ADMITTED', 'Rifa B não deveria ser afetada pela fila da Rifa A')

    // Libera buyerRifaB
    await reqJson(buyerRifaB, `/api/public/raffles/${rifaB.slug}/queue/release`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entryId: eB.json.queue.entryId }),
    })

    console.log('=== [4] Reentrada na mesma sessão (F5 não duplica posição na fila) ===')
    const e3Repetido = await reqJson(buyer3, `/api/public/raffles/${rifaA.slug}/queue/enter`, { method: 'POST' })
    assert(
      e3Repetido.json.queue.entryId === e3.json.queue.entryId &&
        e3Repetido.json.queue.position === 1 &&
        e3Repetido.json.queue.totalWaiting === 2,
      'Reentrada da mesma sessão deveria manter exatamente o mesmo entryId e posição #1'
    )

    // Chamada direta em POST /orders sem token enquanto Rifa A está lotada deve exigir fila (429)
    const bypassAttempt = await reqJson(new CookieJar(), `/api/public/raffles/${rifaA.slug}/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ticketCodes: ['001'],
        buyerName: 'Fura Fila',
        buyerPhone: '11999990000',
        buyerEmail: 'furafila@teste.local',
      }),
    })
    assert(bypassAttempt.status === 429 && bypassAttempt.json.queueRequired === true, 'Bypass direto sem token com rifa cheia deveria retornar 429 queueRequired')

    console.log('=== [5] Proteção contra requisições duplicadas em paralelo + liberação imediata ao criar pré-compra ===')
    // Buyer 1 dispara 2 requisições PARALELAS usando o MESMO token de uso único
    const [ord1a, ord1b] = await Promise.all([
      reqJson(buyer1, `/api/public/raffles/${rifaA.slug}/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ticketCodes: ['001'],
          buyerName: 'Comprador Um',
          buyerPhone: '11999990001',
          buyerEmail: 'c1@teste.local',
          queueToken: e1.json.queue.queueToken,
        }),
      }),
      reqJson(buyer1, `/api/public/raffles/${rifaA.slug}/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ticketCodes: ['002'],
          buyerName: 'Comprador Um Duplicado',
          buyerPhone: '11999990001',
          buyerEmail: 'c1@teste.local',
          queueToken: e1.json.queue.queueToken,
        }),
      }),
    ])

    const statusesDuplicados = [ord1a.status, ord1b.status].sort((a, b) => a - b)
    assert(
      statusesDuplicados[0] === 201 && statusesDuplicados[1] >= 400,
      `Apenas 1 envio paralelo com mesmo token deve passar (201) e o outro falhar (>=400); veio ${JSON.stringify(statusesDuplicados)}`
    )

    const pedidoBuyer1 = ord1a.status === 201 ? ord1a.json.order : ord1b.json.order

    // Como Buyer 1 concluiu a pré-compra, a vaga foi liberada IMEDIATAMENTE (não ficou presa nos 5 min!)
    // Logo, Buyer 3 (#1 da fila FIFO) deve ser promovido para ADMITTED e Buyer 4 sobe para #1!
    const st3 = await reqJson(
      buyer3,
      `/api/public/raffles/${rifaA.slug}/queue/status?entryId=${e3.json.queue.entryId}`
    )
    const st4 = await reqJson(
      buyer4,
      `/api/public/raffles/${rifaA.slug}/queue/status?entryId=${e4.json.queue.entryId}`
    )
    assert(st3.json.queue.status === 'ADMITTED' && st3.json.queue.queueToken, 'Buyer 3 deveria ser promovido imediatamente após Buyer 1 registrar pré-compra')
    assert(st4.json.queue.status === 'WAITING' && st4.json.queue.position === 1, 'Buyer 4 deveria avançar para posição #1')

    console.log('=== [6] Expiração automática por TTL de vaga abandonada + promoção do próximo ===')
    // Força expiração de TTL na vaga do Buyer 2 para simular abandono
    await prisma.purchaseQueueEntry.update({
      where: { id: e2.json.queue.entryId },
      data: { expiresAt: new Date(Date.now() - 5000) },
    })

    // Tentar usar o token expirado do Buyer 2 deve falhar (409) e promover Buyer 4!
    const usoExpirado = await reqJson(buyer2, `/api/public/raffles/${rifaA.slug}/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ticketCodes: ['003'],
        buyerName: 'Buyer Dois Expirado',
        buyerPhone: '11999990002',
        buyerEmail: 'c2@teste.local',
        queueToken: e2.json.queue.queueToken,
      }),
    })
    assert(usoExpirado.status === 403 || usoExpirado.status === 409, `Token expirado deveria ser bloqueado, veio ${usoExpirado.status}`)

    const st4Promovido = await reqJson(
      buyer4,
      `/api/public/raffles/${rifaA.slug}/queue/status?entryId=${e4.json.queue.entryId}`
    )
    assert(st4Promovido.json.queue.status === 'ADMITTED' && st4Promovido.json.queue.queueToken, 'Buyer 4 deveria ser promovido após expiração do TTL do Buyer 2')

    console.log('=== [7] Integridade de pagamento Pix + recuperação após falha na pré-compra ===')
    // Paga o pedido do Buyer 1 via Pix Automático + webhook local -> cota 001 vira PAID
    const pix1 = await reqJson(buyer1, `/api/public/orders/${pedidoBuyer1.id}/pix-auto`, {
      method: 'POST',
    })
    assert(pix1.status === 200 || pix1.status === 201, 'Geração Pix Auto falhou')

    const wh1 = await reqJson(buyer1, '/api/webhooks/pix', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        providerRef: pix1.json.payment.providerRef,
        status: 'CONFIRMED',
      }),
    })
    assert(wh1.status === 200, 'Confirmação Pix falhou')

    // Coloca Buyer 5 esperando na fila da Rifa A (ocupada por Buyer 3 e Buyer 4)
    const buyer5 = new CookieJar()
    const e5 = await reqJson(buyer5, `/api/public/raffles/${rifaA.slug}/queue/enter`, { method: 'POST' })
    assert(e5.json.queue.status === 'WAITING' && e5.json.queue.position === 1, 'Buyer 5 deveria esperar em #1')

    // Buyer 3 tenta comprar a mesma cota que acabou de ser PAGA -> falha (400) -> vaga é marcada FAILED e liberada -> Buyer 5 é promovido!
    const falhaBuyer3 = await reqJson(buyer3, `/api/public/raffles/${rifaA.slug}/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ticketCodes: pedidoBuyer1.codes,
        buyerName: 'Buyer Tres Falha',
        buyerPhone: '11999990003',
        buyerEmail: 'c3@teste.local',
        queueToken: st3.json.queue.queueToken,
      }),
    })
    assert(
      falhaBuyer3.status === 400,
      `Compra de cota já PAGA (${pedidoBuyer1.codes.join(',')}) deveria retornar 400, veio ${falhaBuyer3.status}`
    )

    const st5 = await reqJson(
      buyer5,
      `/api/public/raffles/${rifaA.slug}/queue/status?entryId=${e5.json.queue.entryId}`
    )
    assert(st5.json.queue.status === 'ADMITTED', 'Após falha na pré-compra do Buyer 3, vaga deveria liberar e promover Buyer 5')

    // Libera Buyer 4 e Buyer 5 antes do próximo teste
    await Promise.all([
      reqJson(buyer4, `/api/public/raffles/${rifaA.slug}/queue/release`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entryId: e4.json.queue.entryId }),
      }),
      reqJson(buyer5, `/api/public/raffles/${rifaA.slug}/queue/release`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entryId: e5.json.queue.entryId }),
      }),
    ])

    console.log('=== [8] Limite global de segurança entre múltiplas rifas ===')
    // Limite global = 3, Rifa A = 2, Rifa B = 2
    await reqJson(adminJar, '/api/admin/capacity/config', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        scope: 'global',
        defaultRaffleLimit: 2,
        globalMaxConcurrent: 3,
      }),
    })

    const g1 = new CookieJar()
    const g2 = new CookieJar()
    const g3 = new CookieJar()
    const g4 = new CookieJar()

    const rg1 = await reqJson(g1, `/api/public/raffles/${rifaA.slug}/queue/enter`, { method: 'POST' })
    const rg2 = await reqJson(g2, `/api/public/raffles/${rifaA.slug}/queue/enter`, { method: 'POST' })
    const rg3 = await reqJson(g3, `/api/public/raffles/${rifaB.slug}/queue/enter`, { method: 'POST' })
    // Global agora está 3/3 -> g4 na Rifa B (que só tem 1/2!) deve aguardar pelo limite global!
    const rg4 = await reqJson(g4, `/api/public/raffles/${rifaB.slug}/queue/enter`, { method: 'POST' })

    assert(rg1.json.queue.status === 'ADMITTED', 'g1 deveria ser ADMITTED')
    assert(rg2.json.queue.status === 'ADMITTED', 'g2 deveria ser ADMITTED')
    assert(rg3.json.queue.status === 'ADMITTED', 'g3 deveria ser ADMITTED')
    assert(rg4.json.queue.status === 'WAITING', 'g4 deveria aguardar pois capacidade global 3/3 foi atingida')

    // Quando g1 libera na Rifa A, capacidade global cai para 2/3 e g4 na Rifa B é promovido!
    await reqJson(g1, `/api/public/raffles/${rifaA.slug}/queue/release`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entryId: rg1.json.queue.entryId }),
    })

    const stG4 = await reqJson(
      g4,
      `/api/public/raffles/${rifaB.slug}/queue/status?entryId=${rg4.json.queue.entryId}`
    )
    assert(stG4.json.queue.status === 'ADMITTED', 'g4 na Rifa B deveria ser promovido assim que vaga global abriu')

    // Limpa vagas g2, g3, g4
    await Promise.all([
      reqJson(g2, `/api/public/raffles/${rifaA.slug}/queue/release`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entryId: rg2.json.queue.entryId }),
      }),
      reqJson(g3, `/api/public/raffles/${rifaB.slug}/queue/release`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entryId: rg3.json.queue.entryId }),
      }),
      reqJson(g4, `/api/public/raffles/${rifaB.slug}/queue/release`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entryId: rg4.json.queue.entryId }),
      }),
    ])

    console.log('=== [9] Concorrência paralela real (20 compradores simultâneos na Rifa B com limite 5) ===')
    await reqJson(adminJar, '/api/admin/capacity/config', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        scope: 'global',
        defaultRaffleLimit: 5,
        globalMaxConcurrent: 50,
      }),
    })

    const jars20 = Array.from({ length: 20 }, () => new CookieJar())
    const resultados20 = await Promise.all(
      jars20.map((jar) =>
        reqJson(jar, `/api/public/raffles/${rifaB.slug}/queue/enter`, { method: 'POST' })
      )
    )

    const admitidos20 = resultados20.filter((r) => r.json?.queue?.status === 'ADMITTED')
    const esperando20 = resultados20.filter((r) => r.json?.queue?.status === 'WAITING')
    const posicoesUnicas = new Set(esperando20.map((r) => r.json.queue.position))

    assert(
      admitidos20.length === 5,
      `Esperado exatamente 5 ADMITTED sob concorrência, veio ${admitidos20.length}`
    )
    assert(
      esperando20.length === 15,
      `Esperado exatamente 15 WAITING sob concorrência, veio ${esperando20.length}`
    )
    assert(
      posicoesUnicas.size === 15,
      `Esperado 15 posições FIFO distintas sem duplicação, veio ${posicoesUnicas.size}`
    )

    console.log('=== [10] Rajada de leitura pública na cartela (60 GET /board paralelos) ===')
    const tInicioBoard = Date.now()
    const leituras60 = await Promise.all(
      Array.from({ length: 60 }, () =>
        fetch(`${BASE}/api/public/raffles/${rifaA.slug}/board`)
      )
    )
    const duracaoBoardMs = Date.now() - tInicioBoard
    assert(
      leituras60.every((r) => r.status === 200),
      'Todas as 60 leituras paralelas da cartela devem retornar HTTP 200'
    )
    console.log(`   -> 60 leituras paralelas de /board concluídas em ${duracaoBoardMs} ms`)

    console.log('=== [11] Conferindo painel admin (/api/admin/capacity) e manutenção ===')
    const painelFinal = await reqJson(adminJar, '/api/admin/capacity')
    assert(painelFinal.status === 200, 'Painel admin falhou')
    const metricaB = painelFinal.json.raffles.find((r) => r.id === rifaB.id)
    assert(
      metricaB && metricaB.activeOperations === 5 && metricaB.waitingCount === 15 && metricaB.peakQueueSize >= 15,
      `Métricas da Rifa B no painel admin incorretas: ${JSON.stringify(metricaB)}`
    )

    const manutencao = await reqJson(adminJar, '/api/admin/capacity', { method: 'POST' })
    assert(manutencao.status === 200 && manutencao.json.maintenance, 'Execução manual da manutenção falhou')

    console.log('\nTODOS_OS_TESTES_DE_CAPACIDADE_E_FILA_PASSARAM!')
  } finally {
    // Limpa contas e rifas temporárias e restaura limites globais originais
    await prisma.user.deleteMany({
      where: { email: { in: [adminEmail, userEmail] } },
    })
    await prisma.platformCapacityConfig.upsert({
      where: { id: 'default' },
      update: {
        defaultRaffleLimit: configAnterior?.defaultRaffleLimit ?? 100,
        globalMaxConcurrent: configAnterior?.globalMaxConcurrent ?? 500,
        grantTtlSeconds: configAnterior?.grantTtlSeconds ?? 45,
        waitingTtlSeconds: configAnterior?.waitingTtlSeconds ?? 90,
      },
      create: {
        id: 'default',
        defaultRaffleLimit: 100,
        globalMaxConcurrent: 500,
        grantTtlSeconds: 45,
        waitingTtlSeconds: 90,
      },
    })
    await prisma.$disconnect()
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
