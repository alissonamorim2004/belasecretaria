// "Testar a Bela": a profissional logada conversa com a Bela como se fosse cliente.
// Confere o login, acha o studio dela e repassa a mensagem para o n8n (fluxo bela-teste).
// Nada é gravado na agenda.
import { createClient } from 'npm:@supabase/supabase-js@2'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const resposta = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

// limite simples por studio (memória da instância da função)
const ultimos = new Map<string, number[]>()
function excedeu(chave: string, max = 30, janelaMs = 10 * 60 * 1000) {
  const agora = Date.now()
  const lista = (ultimos.get(chave) ?? []).filter((t) => agora - t < janelaMs)
  lista.push(agora)
  ultimos.set(chave, lista)
  return lista.length > max
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return resposta({ ok: false, erro: 'metodo' }, 405)

  const url = Deno.env.get('SUPABASE_URL')!
  const anon = Deno.env.get('SUPABASE_ANON_KEY')!
  const servico = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

  const auth = req.headers.get('Authorization') ?? ''
  const usuario = createClient(url, anon, { global: { headers: { Authorization: auth } } })
  const { data: u } = await usuario.auth.getUser()
  if (!u?.user) return resposta({ ok: false, erro: 'sem_login' }, 401)

  let corpo: { mensagem?: string; sessao?: string }
  try {
    corpo = await req.json()
  } catch {
    return resposta({ ok: false, erro: 'corpo_invalido' }, 400)
  }
  const mensagem = String(corpo.mensagem ?? '').trim().slice(0, 800)
  const sessao = String(corpo.sessao ?? '').replace(/[^a-z0-9-]/gi, '').slice(0, 40)
  if (!mensagem || !sessao) return resposta({ ok: false, erro: 'mensagem_vazia' }, 400)

  const admin = createClient(url, servico, { auth: { persistSession: false } })
  const { data: studio } = await admin.from('studios').select('id').eq('owner_id', u.user.id).maybeSingle()
  if (!studio) return resposta({ ok: false, erro: 'sem_studio' }, 404)
  if (excedeu(studio.id)) return resposta({ ok: false, erro: 'muitas_mensagens' }, 429)

  const { data: cfg } = await admin.from('config_sistema').select('chave, valor').in('chave', ['n8n_url', 'webhook_secret'])
  const c = Object.fromEntries((cfg ?? []).map((r) => [r.chave, r.valor]))
  if (!c.n8n_url || !c.webhook_secret) return resposta({ ok: false, erro: 'n8n_nao_configurado' }, 503)

  try {
    const r = await fetch(`${String(c.n8n_url).replace(/\/+$/, '')}/webhook/bela-teste`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-bela-secret': c.webhook_secret },
      body: JSON.stringify({ studio_id: studio.id, sessao, mensagem }),
      signal: AbortSignal.timeout(60_000),
    })
    if (!r.ok) return resposta({ ok: false, erro: 'n8n_' + r.status }, 502)
    const dados = await r.json()
    return resposta({ ok: true, baloes: dados.baloes ?? [], fotos: dados.fotos ?? [], acoes: dados.acoes ?? [] })
  } catch (e) {
    return resposta({ ok: false, erro: 'n8n_indisponivel', detalhe: String(e).slice(0, 200) }, 502)
  }
})
