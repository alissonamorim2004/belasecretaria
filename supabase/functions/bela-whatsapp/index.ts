// Conectar o WhatsApp da profissional pelo painel (Evolution API v2).
//   acao "conectar"    → cria a instância (se não existir), liga o webhook do n8n e devolve
//                        o código de pareamento (celular) ou o QR code (computador)
//   acao "estado"      → status da conexão; quando conecta, grava o número do WhatsApp no studio
//   acao "desconectar" → desliga o WhatsApp (a instância continua, para reconectar depois)
//
// Segredos da função (supabase secrets set ...): EVOLUTION_URL e EVOLUTION_API_KEY (chave global).
// A chave global nunca sai daqui: nem painel, nem git.
import { createClient } from 'npm:@supabase/supabase-js@2'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const resposta = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

const EVO = (Deno.env.get('EVOLUTION_URL') ?? '').replace(/\/+$/, '')
const EVO_KEY = Deno.env.get('EVOLUTION_API_KEY') ?? ''

async function evo(metodo: string, caminho: string, corpo?: unknown) {
  const r = await fetch(EVO + caminho, {
    method: metodo,
    headers: { apikey: EVO_KEY, 'Content-Type': 'application/json' },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
    signal: AbortSignal.timeout(25_000),
  })
  const texto = await r.text()
  let dados: any = null
  try { dados = JSON.parse(texto) } catch { dados = { bruto: texto.slice(0, 300) } }
  if (r.status === 503 && JSON.stringify(dados).includes('LICENSE_REQUIRED')) {
    throw new Error('evolution_sem_licenca')
  }
  return { ok: r.ok, status: r.status, dados }
}

const telefone = (s: unknown) => {
  let d = String(s ?? '').replace(/\D/g, '')
  if (d.length === 10 || d.length === 11) d = '55' + d
  return d.length >= 12 && d.length <= 13 ? d : null
}
const novoToken = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, '0')).join('')

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return resposta({ ok: false, erro: 'metodo' }, 405)
  if (!EVO || !EVO_KEY) return resposta({ ok: false, erro: 'evolution_nao_configurada' }, 503)

  const url = Deno.env.get('SUPABASE_URL')!
  const usuario = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  })
  const { data: u } = await usuario.auth.getUser()
  if (!u?.user) return resposta({ ok: false, erro: 'sem_login' }, 401)

  let corpo: { acao?: string; modo?: string; numero?: string }
  try { corpo = await req.json() } catch { return resposta({ ok: false, erro: 'corpo_invalido' }, 400) }

  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  const { data: studio } = await admin.from('studios')
    .select('id, slug, evolution_instance, evolution_status, telefone_whatsapp')
    .eq('owner_id', u.user.id).maybeSingle()
  if (!studio) return resposta({ ok: false, erro: 'sem_studio' }, 404)

  try {
    if (corpo.acao === 'conectar') return resposta(await conectar(admin, studio, corpo))
    if (corpo.acao === 'estado') return resposta(await estado(admin, studio))
    if (corpo.acao === 'desconectar') return resposta(await desconectar(admin, studio))
    return resposta({ ok: false, erro: 'acao_invalida' }, 400)
  } catch (e) {
    const msg = String((e as Error)?.message ?? e)
    if (msg === 'evolution_sem_licenca') return resposta({ ok: false, erro: msg }, 503)
    return resposta({ ok: false, erro: 'evolution_indisponivel', detalhe: msg.slice(0, 200) }, 502)
  }
})

type Studio = { id: string; slug: string; evolution_instance: string | null; evolution_status: string; telefone_whatsapp: string | null }

async function webhookDoN8n(admin: any) {
  const { data } = await admin.from('config_sistema').select('chave, valor').in('chave', ['n8n_url', 'webhook_secret'])
  const c = Object.fromEntries((data ?? []).map((r: any) => [r.chave, r.valor]))
  if (!c.n8n_url) throw new Error('n8n_url não configurado em config_sistema')
  const base = String(c.n8n_url).replace(/\/+$/, '') + '/webhook/bela'
  return c.webhook_secret ? `${base}?t=${encodeURIComponent(c.webhook_secret)}` : base
}

async function conectar(admin: any, studio: Studio, corpo: { modo?: string; numero?: string }) {
  const modo = corpo.modo === 'qr' ? 'qr' : 'codigo'
  const numero = telefone(corpo.numero)
  if (modo === 'codigo' && !numero) return { ok: false, erro: 'telefone_invalido' }

  let instancia = studio.evolution_instance
  if (!instancia) {
    instancia = ('bela_' + studio.slug).toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40)
    const token = novoToken()
    const criada = await evo('POST', '/instance/create', {
      instanceName: instancia, token, integration: 'WHATSAPP-BAILEYS', qrcode: false,
      groupsIgnore: true, alwaysOnline: false, readMessages: false, readStatus: false, syncFullHistory: false,
    })
    let tokenFinal = typeof criada.dados?.hash === 'string' ? criada.dados.hash : (criada.dados?.hash?.apikey ?? token)
    if (!criada.ok) {
      // o nome já existe na Evolution (ex.: criada antes na mão): reaproveita e busca a chave dela
      const existe = await evo('GET', `/instance/fetchInstances?instanceName=${encodeURIComponent(instancia)}`)
      const inst = Array.isArray(existe.dados) ? existe.dados[0] : null
      if (!existe.ok || !inst) return { ok: false, erro: 'nao_criou_instancia', detalhe: JSON.stringify(criada.dados).slice(0, 200) }
      tokenFinal = inst.token ?? inst.instance?.token ?? inst.hash ?? tokenFinal
    }
    await admin.from('studio_segredos').upsert({ studio_id: studio.id, evolution_token: tokenFinal, updated_at: new Date().toISOString() })
    await admin.from('studios').update({ evolution_instance: instancia }).eq('id', studio.id)
  }

  // webhook do n8n (sempre reaplica: corrige instância antiga ou URL que mudou)
  await evo('POST', `/webhook/set/${instancia}`, {
    webhook: {
      enabled: true, url: await webhookDoN8n(admin), byEvents: false, base64: false,
      events: ['MESSAGES_UPSERT', 'CONNECTION_UPDATE'],
    },
  })

  const r = await evo('GET', `/instance/connect/${instancia}${modo === 'codigo' ? `?number=${numero}` : ''}`)
  if (r.dados?.instance?.state === 'open') return await estado(admin, { ...studio, evolution_instance: instancia })
  if (!r.ok) return { ok: false, erro: 'nao_gerou_codigo', detalhe: JSON.stringify(r.dados).slice(0, 200) }

  await admin.from('studios').update({ evolution_status: 'aguardando' }).eq('id', studio.id)
  return {
    ok: true,
    estado: 'aguardando',
    codigo: modo === 'codigo' ? (r.dados?.pairingCode ?? null) : null,
    qr: modo === 'qr' ? (r.dados?.base64 ?? null) : null,
  }
}

async function estado(admin: any, studio: Studio) {
  if (!studio.evolution_instance) return { ok: true, estado: 'desconectado' }
  const r = await evo('GET', `/instance/connectionState/${studio.evolution_instance}`)
  const st = String(r.dados?.instance?.state ?? r.dados?.state ?? 'close')
  const status = st === 'open' ? 'conectado' : st === 'connecting' ? 'aguardando' : 'desconectado'
  const muda: Record<string, unknown> = {}
  let tel = studio.telefone_whatsapp
  if (status === 'conectado') {
    const f = await evo('GET', `/instance/fetchInstances?instanceName=${encodeURIComponent(studio.evolution_instance)}`)
    const inst = Array.isArray(f.dados) ? f.dados[0] : null
    const dono = String(inst?.ownerJid ?? inst?.instance?.owner ?? inst?.owner ?? '').split('@')[0].split(':')[0]
    if (/^\d{12,13}$/.test(dono) && dono !== tel) { tel = dono; muda.telefone_whatsapp = dono }
  }
  if (status !== studio.evolution_status) muda.evolution_status = status
  if (Object.keys(muda).length) await admin.from('studios').update(muda).eq('id', studio.id)
  return { ok: true, estado: status, telefone: tel }
}

async function desconectar(admin: any, studio: Studio) {
  if (studio.evolution_instance) await evo('DELETE', `/instance/logout/${studio.evolution_instance}`)
  await admin.from('studios').update({ evolution_status: 'desconectado' }).eq('id', studio.id)
  return { ok: true, estado: 'desconectado' }
}
