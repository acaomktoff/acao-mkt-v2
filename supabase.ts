// scripts/seed.js
// Cria organização inicial e usuário admin no Supabase
// Executado pelo GitHub Actions após o schema SQL

const SUPABASE_URL             = process.env.SUPABASE_URL
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY
const SUPABASE_DB_URL          = process.env.SUPABASE_DB_URL
const ADMIN_EMAIL              = process.env.ADMIN_EMAIL    || 'admin@acaomkt.com'
const ADMIN_PASSWORD           = process.env.ADMIN_PASSWORD || 'AcaoMKT@2025'
const ADMIN_NAME               = process.env.ADMIN_NAME     || 'Administrador'

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('❌ SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY são obrigatórios.')
  process.exit(1)
}

const headers = {
  'Content-Type':  'application/json',
  'apikey':        SUPABASE_SERVICE_ROLE_KEY,
  'Authorization': `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
  'Prefer':        'return=representation',
}

async function req(method, path, body) {
  const res = await fetch(`${SUPABASE_URL}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  })
  const text = await res.text()
  try { return { ok: res.ok, status: res.status, data: JSON.parse(text) } }
  catch { return { ok: res.ok, status: res.status, data: text } }
}

async function main() {
  console.log('\n🎯 Ação MKT Offline — Setup inicial\n')
  console.log(`📡 Supabase: ${SUPABASE_URL}`)

  // 1. Verificar se organização demo já existe
  console.log('\n1️⃣  Verificando organização...')
  const orgCheck = await req('GET', '/rest/v1/organizations?slug=eq.acao-mkt-demo&select=id')
  
  let orgId = 'a0000000-0000-0000-0000-000000000001'
  
  if (orgCheck.data?.length > 0) {
    orgId = orgCheck.data[0].id
    console.log(`   ✅ Organização já existe (id: ${orgId})`)
  } else {
    // Criar organização
    const orgRes = await req('POST', '/rest/v1/organizations', {
      id:           orgId,
      name:         'Ação MKT Offline',
      slug:         'acao-mkt-demo',
      plan:         'pro',
      max_promoters: 50,
    })
    if (!orgRes.ok) {
      console.log(`   ⚠️  Organização pode já existir, continuando...`)
    } else {
      console.log(`   ✅ Organização criada (id: ${orgId})`)
    }
  }

  // 2. Criar usuário admin no Supabase Auth
  console.log('\n2️⃣  Criando usuário admin...')
  console.log(`   Email: ${ADMIN_EMAIL}`)

  // Verificar se já existe
  const userCheck = await req('GET', `/auth/v1/admin/users?email=${encodeURIComponent(ADMIN_EMAIL)}`)
  
  let userId = null

  if (userCheck.data?.users?.length > 0) {
    userId = userCheck.data.users[0].id
    console.log(`   ✅ Usuário já existe no Auth (id: ${userId})`)
  } else {
    // Criar no Auth
    const authRes = await req('POST', '/auth/v1/admin/users', {
      email:            ADMIN_EMAIL,
      password:         ADMIN_PASSWORD,
      email_confirm:    true,
      user_metadata:    { full_name: ADMIN_NAME },
    })

    if (!authRes.ok) {
      console.error('   ❌ Erro ao criar usuário no Auth:', authRes.data)
      process.exit(1)
    }

    userId = authRes.data.id
    console.log(`   ✅ Usuário criado no Auth (id: ${userId})`)
  }

  // 3. Criar perfil na tabela users
  console.log('\n3️⃣  Criando perfil do admin...')

  const profileCheck = await req('GET', `/rest/v1/users?id=eq.${userId}&select=id`)

  if (profileCheck.data?.length > 0) {
    console.log('   ✅ Perfil já existe na tabela users')
  } else {
    const profileRes = await req('POST', '/rest/v1/users', {
      id:              userId,
      organization_id: orgId,
      email:           ADMIN_EMAIL,
      full_name:       ADMIN_NAME,
      role:            'admin',
      is_active:       true,
    })

    if (!profileRes.ok) {
      console.error('   ❌ Erro ao criar perfil:', profileRes.data)
      process.exit(1)
    }
    console.log('   ✅ Perfil criado na tabela users')
  }

  // 4. Criar promotores de demonstração
  console.log('\n4️⃣  Criando promotores de demonstração...')

  const promotores = [
    { email: 'carlos@acaomkt.com',  full_name: 'Carlos Silva'   },
    { email: 'julia@acaomkt.com',   full_name: 'Julia Mendes'   },
    { email: 'ana@acaomkt.com',     full_name: 'Ana Beatriz'    },
    { email: 'marcos@acaomkt.com',  full_name: 'Marcos Alves'   },
    { email: 'pedro@acaomkt.com',   full_name: 'Pedro Costa'    },
    { email: 'rafael@acaomkt.com',  full_name: 'Rafael Fonseca' },
  ]

  for (const p of promotores) {
    const check = await req('GET', `/auth/v1/admin/users?email=${encodeURIComponent(p.email)}`)
    
    if (check.data?.users?.length > 0) {
      console.log(`   ⏭️  ${p.full_name} já existe`)
      continue
    }

    const authRes = await req('POST', '/auth/v1/admin/users', {
      email:         p.email,
      password:      'Promotor@2025',
      email_confirm: true,
      user_metadata: { full_name: p.full_name },
    })

    if (!authRes.ok) {
      console.warn(`   ⚠️  Erro ao criar ${p.full_name}:`, authRes.data?.message)
      continue
    }

    await req('POST', '/rest/v1/users', {
      id:              authRes.data.id,
      organization_id: orgId,
      email:           p.email,
      full_name:       p.full_name,
      role:            'promotor',
      is_active:       true,
    })

    console.log(`   ✅ ${p.full_name} criado`)
  }

  // 5. Criar campanha de demonstração
  console.log('\n5️⃣  Criando campanha de demonstração...')

  const campCheck = await req('GET', '/rest/v1/campaigns?name=eq.Ação+Verão+2025+—+Centro&select=id')

  if (campCheck.data?.length > 0) {
    console.log('   ⏭️  Campanha de demo já existe')
  } else {
    const campRes = await req('POST', '/rest/v1/campaigns', {
      organization_id:   orgId,
      name:              'Ação Verão 2025 — Centro',
      type:              'panfletagem',
      status:            'active',
      admin_id:          userId,
      region:            'Centro — Passo Fundo, RS',
      target_leaflets:   1200,
      starts_at:         new Date().toISOString(),
      ends_at:           new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      work_start_time:   '09:00',
      work_end_time:     '18:00',
      alert_stopped_min: 15,
      alert_offroute_m:  200,
    })

    if (campRes.ok) {
      console.log(`   ✅ Campanha de demo criada (id: ${campRes.data[0]?.id})`)
    } else {
      console.warn('   ⚠️  Campanha pode já existir:', campRes.data?.message)
    }
  }

  // Resumo final
  console.log('\n' + '='.repeat(50))
  console.log('🎉 Setup concluído com sucesso!\n')
  console.log(`📡 Supabase URL:    ${SUPABASE_URL}`)
  console.log(`👤 Admin email:     ${ADMIN_EMAIL}`)
  console.log(`🔑 Admin senha:     ${ADMIN_PASSWORD}`)
  console.log(`🏢 Organização:     Ação MKT Offline`)
  console.log(`📣 Campanha demo:   Ação Verão 2025 — Centro`)
  console.log('\n🚀 Próximo passo: configure o Railway e faça o deploy do backend!')
  console.log('='.repeat(50) + '\n')
}

main().catch(err => {
  console.error('❌ Erro fatal:', err)
  process.exit(1)
})
