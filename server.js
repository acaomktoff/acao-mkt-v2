// server.js — Ação MKT Offline Backend
// Arquivo único — sem TypeScript, sem compilação
const http = require('http')
const url  = require('url')

const PORT = process.env.PORT || 3000

const SUPABASE_URL = process.env.SUPABASE_URL
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY

const headers = {
  'Access-Control-Allow-Origin':  '*',
  'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type,Authorization,apikey',
  'Content-Type': 'application/json',
}

async function supabase(method, path, body) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1${path}`, {
    method,
    headers: {
      'apikey':        SUPABASE_KEY,
      'Authorization': `Bearer ${SUPABASE_KEY}`,
      'Content-Type':  'application/json',
      'Prefer':        'return=representation',
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  return res.json().catch(() => ({}))
}

async function supabaseAuth(method, path, body) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1${path}`, {
    method,
    headers: {
      'apikey':        SUPABASE_KEY,
      'Authorization': `Bearer ${SUPABASE_KEY}`,
      'Content-Type':  'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  return res.json().catch(() => ({}))
}

function respond(res, status, data) {
  res.writeHead(status, headers)
  res.end(JSON.stringify(data))
}

async function getBody(req) {
  return new Promise((resolve) => {
    let body = ''
    req.on('data', chunk => body += chunk)
    req.on('end', () => {
      try { resolve(JSON.parse(body)) }
      catch { resolve({}) }
    })
  })
}

async function getUser(req) {
  const auth = req.headers.authorization
  if (!auth?.startsWith('Bearer ')) return null
  const token = auth.slice(7)
  const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { 'apikey': SUPABASE_KEY, 'Authorization': `Bearer ${token}` }
  })
  const user = await res.json().catch(() => null)
  if (!user?.id) return null
  const profiles = await supabase('GET', `/users?id=eq.${user.id}&select=*`)
  return Array.isArray(profiles) ? profiles[0] : null
}

const server = http.createServer(async (req, res) => {
  const parsed  = url.parse(req.url, true)
  const path    = parsed.pathname
  const method  = req.method

  // CORS preflight
  if (method === 'OPTIONS') {
    res.writeHead(204, headers)
    return res.end()
  }

  console.log(`${method} ${path}`)

  // ── Health check ─────────────────────────────────────────
  if (path === '/health') {
    return respond(res, 200, {
      status:  'ok',
      service: 'acao-mkt-backend',
      version: '1.0.0',
      ts:      new Date().toISOString(),
      supabase: SUPABASE_URL ? 'configurado' : 'NÃO configurado',
    })
  }

  // ── Auth: login ───────────────────────────────────────────
  if (path === '/api/auth/login' && method === 'POST') {
    const body = await getBody(req)
    if (!body.email || !body.password)
      return respond(res, 400, { error: 'email e password obrigatórios' })

    const data = await supabaseAuth('POST', '/token?grant_type=password', {
      email: body.email, password: body.password,
    })

    if (data.error || !data.access_token)
      return respond(res, 401, { error: 'Email ou senha incorretos' })

    // Busca perfil
    const user = await supabase('GET', `/users?id=eq.${data.user.id}&select=*`)
    return respond(res, 200, {
      access_token: data.access_token,
      user: Array.isArray(user) ? user[0] : null,
    })
  }

  // ── Auth: me ──────────────────────────────────────────────
  if (path === '/api/auth/me' && method === 'GET') {
    const user = await getUser(req)
    if (!user) return respond(res, 401, { error: 'Não autenticado' })
    return respond(res, 200, user)
  }

  // ── Campanhas ─────────────────────────────────────────────
  if (path === '/api/campaigns' && method === 'GET') {
    const user = await getUser(req)
    if (!user) return respond(res, 401, { error: 'Não autenticado' })

    let query = `/campaigns?organization_id=eq.${user.organization_id}&order=starts_at.desc`
    if (parsed.query.status) query += `&status=eq.${parsed.query.status}`
    const data = await supabase('GET', query)
    return respond(res, 200, data)
  }

  if (path === '/api/campaigns' && method === 'POST') {
    const user = await getUser(req)
    if (!user) return respond(res, 401, { error: 'Não autenticado' })
    if (user.role !== 'admin') return respond(res, 403, { error: 'Apenas admins podem criar campanhas' })

    const body = await getBody(req)
    const data = await supabase('POST', '/campaigns', {
      ...body,
      organization_id: user.organization_id,
      admin_id: user.id,
      status: 'draft',
    })
    return respond(res, 201, Array.isArray(data) ? data[0] : data)
  }

  if (path.startsWith('/api/campaigns/') && method === 'GET') {
    const user = await getUser(req)
    if (!user) return respond(res, 401, { error: 'Não autenticado' })
    const id = path.split('/')[3]
    const data = await supabase('GET', `/vw_campaign_summary?id=eq.${id}`)
    return respond(res, 200, Array.isArray(data) ? data[0] : data)
  }

  // ── Localização (GPS ping) ────────────────────────────────
  if (path === '/api/locations/ping' && method === 'POST') {
    const user = await getUser(req)
    if (!user) return respond(res, 401, { error: 'Não autenticado' })

    const body = await getBody(req)
    await supabase('POST', '/location_logs', {
      promoter_id:     user.id,
      campaign_id:     body.campaign_id,
      lat:             body.lat,
      lng:             body.lng,
      accuracy_m:      body.accuracy_m,
      speed_kmh:       body.speed_kmh || 0,
      battery_level:   body.battery_level,
      is_offline_sync: body.is_offline_sync || false,
      recorded_at:     body.recorded_at || new Date().toISOString(),
    })
    return respond(res, 200, { ok: true, ts: new Date().toISOString() })
  }

  // ── Evidências ────────────────────────────────────────────
  if (path === '/api/evidences' && method === 'GET') {
    const user = await getUser(req)
    if (!user) return respond(res, 401, { error: 'Não autenticado' })

    let query = `/evidences?order=captured_at.desc`
    if (parsed.query.campaign_id) query += `&campaign_id=eq.${parsed.query.campaign_id}`
    if (user.role === 'promotor')  query += `&promoter_id=eq.${user.id}`
    const data = await supabase('GET', query)
    return respond(res, 200, data)
  }

  if (path === '/api/evidences' && method === 'POST') {
    const user = await getUser(req)
    if (!user) return respond(res, 401, { error: 'Não autenticado' })

    const body = await getBody(req)
    const data = await supabase('POST', '/evidences', {
      ...body,
      promoter_id: user.id,
      status:      'pending',
      captured_at: body.captured_at || new Date().toISOString(),
    })
    return respond(res, 201, Array.isArray(data) ? data[0] : data)
  }

  // ── Check-ins ─────────────────────────────────────────────
  if (path === '/api/checkins' && method === 'POST') {
    const user = await getUser(req)
    if (!user) return respond(res, 401, { error: 'Não autenticado' })

    const body = await getBody(req)
    const data = await supabase('POST', '/check_ins', {
      ...body,
      promoter_id: user.id,
      recorded_at: body.recorded_at || new Date().toISOString(),
    })
    return respond(res, 201, Array.isArray(data) ? data[0] : data)
  }

  if (path === '/api/checkins' && method === 'GET') {
    const user = await getUser(req)
    if (!user) return respond(res, 401, { error: 'Não autenticado' })

    let query = `/check_ins?order=recorded_at.desc`
    if (parsed.query.campaign_id) query += `&campaign_id=eq.${parsed.query.campaign_id}`
    if (user.role === 'promotor')  query += `&promoter_id=eq.${user.id}`
    const data = await supabase('GET', query)
    return respond(res, 200, data)
  }

  // ── Alertas ───────────────────────────────────────────────
  if (path === '/api/alerts' && method === 'GET') {
    const user = await getUser(req)
    if (!user) return respond(res, 401, { error: 'Não autenticado' })

    let query = `/alerts?order=triggered_at.desc&limit=50`
    if (parsed.query.campaign_id) query += `&campaign_id=eq.${parsed.query.campaign_id}`
    if (parsed.query.status)      query += `&status=eq.${parsed.query.status}`
    const data = await supabase('GET', query)
    return respond(res, 200, data)
  }

  // ── Ranking ───────────────────────────────────────────────
  if (path === '/api/scores/ranking' && method === 'GET') {
    const user = await getUser(req)
    if (!user) return respond(res, 401, { error: 'Não autenticado' })

    const data = await supabase('GET', `/vw_weekly_ranking?order=rank_position.asc&limit=20`)
    return respond(res, 200, data)
  }

  // ── Promotores ────────────────────────────────────────────
  if (path === '/api/promoters' && method === 'GET') {
    const user = await getUser(req)
    if (!user) return respond(res, 401, { error: 'Não autenticado' })

    const data = await supabase('GET',
      `/users?organization_id=eq.${user.organization_id}&role=eq.promotor&is_active=eq.true&order=full_name.asc`
    )
    return respond(res, 200, data)
  }

  // 404
  return respond(res, 404, { error: `Rota não encontrada: ${method} ${path}` })
})

server.listen(PORT, () => {
  console.log(`\n🎯 Ação MKT Offline Backend`)
  console.log(`🚀 Rodando na porta ${PORT}`)
  console.log(`📡 Supabase: ${SUPABASE_URL || 'NÃO CONFIGURADO'}`)
  console.log(`\n✅ Health check: http://localhost:${PORT}/health\n`)
})
