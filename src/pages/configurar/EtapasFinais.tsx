import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { IconeSeta } from '../../components/icones'
import { Aviso, Botao, cx, Spinner } from '../../components/ui'
import { rpc, supabase } from '../../lib/supabase'
import { dataCurta } from '../../lib/tempo'
import { ehCelular, ehIOS, telefoneBonito, telefoneE164 } from '../../lib/util'
import { useStudioPronto } from '../../state/studio'
import type { EtapaProps } from './etapas'

/** Chama uma edge function e devolve { ok, erro?, ...dados }, lendo o erro do corpo quando vier status 4xx/5xx */
async function funcao<T = Record<string, unknown>>(nome: string, body: Record<string, unknown>): Promise<{ ok: boolean; erro?: string } & T> {
  const { data, error } = await supabase.functions.invoke(nome, { body })
  if (error) {
    let erro = 'indisponivel'
    if ('context' in error) {
      try { erro = (await (error as { context: Response }).context.json()).erro ?? erro } catch { /* sem corpo */ }
    }
    return { ok: false, erro } as { ok: boolean; erro?: string } & T
  }
  return data
}

const ERROS_WHATSAPP: Record<string, string> = {
  telefone_invalido: 'Confira o número: DDD + número, ex.: 69 99999-0000.',
  sem_login: 'Sua sessão expirou. Entre de novo.',
  evolution_nao_configurada: 'A conexão ainda não foi ligada pela equipe da Bela.',
  evolution_sem_licenca: 'O servidor do WhatsApp está aguardando ativação pela equipe da Bela.',
  nao_gerou_codigo: 'Não consegui gerar o código agora. Tente de novo em instantes.',
}
const erroWhatsapp = (e?: string) => ERROS_WHATSAPP[e ?? ''] ?? 'Não consegui falar com o WhatsApp agora. Tente de novo.'

/** Etapa 7. Conectar o WhatsApp: código de pareamento (no celular) ou QR code (no computador). */
export function EtapaWhatsapp({ aoConcluir, rotuloBotao, edicao }: EtapaProps) {
  const { studio, recarregar } = useStudioPronto()
  const [modo, setModo] = useState<'codigo' | 'qr'>(ehCelular() ? 'codigo' : 'qr')
  const [numero, setNumero] = useState(studio.telefone_whatsapp ? telefoneBonito(studio.telefone_whatsapp) : '')
  const [codigo, setCodigo] = useState<string | null>(null)
  const [qr, setQr] = useState<string | null>(null)
  const [carregando, setCarregando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [copiado, setCopiado] = useState(false)
  const [confirmarSaida, setConfirmarSaida] = useState(false)
  const conectado = studio.evolution_status === 'conectado'
  const esperando = Boolean(codigo || qr)

  // Enquanto o código/QR está na tela, confere a cada 4 s se ela já conectou (até 3 min)
  useEffect(() => {
    if (!esperando) return
    let vivo = true
    const inicio = Date.now()
    const t = setInterval(async () => {
      if (Date.now() - inicio > 180_000) {
        clearInterval(t)
        if (vivo) { setCodigo(null); setQr(null); setErro('O código expirou. Gere outro.') }
        return
      }
      const r = await funcao<{ estado: string }>('bela-whatsapp', { acao: 'estado' })
      if (vivo && r.ok && r.estado === 'conectado') {
        clearInterval(t)
        setCodigo(null)
        setQr(null)
        await recarregar()
      }
    }, 4000)
    return () => { vivo = false; clearInterval(t) }
  }, [esperando, recarregar])

  async function gerar() {
    setErro(null)
    const e164 = telefoneE164(numero)
    if (modo === 'codigo' && !e164) return setErro(ERROS_WHATSAPP.telefone_invalido)
    setCarregando(true)
    try {
      const r = await funcao<{ estado: string; codigo?: string; qr?: string }>('bela-whatsapp',
        { acao: 'conectar', modo, numero: e164 })
      if (!r.ok) return setErro(erroWhatsapp(r.erro))
      if (r.estado === 'conectado') return void (await recarregar())
      if (modo === 'codigo' && !r.codigo) return setErro(ERROS_WHATSAPP.nao_gerou_codigo)
      if (modo === 'qr' && !r.qr) return setErro(ERROS_WHATSAPP.nao_gerou_codigo)
      setCodigo(r.codigo ?? null)
      setQr(r.qr ?? null)
    } finally {
      setCarregando(false)
    }
  }

  async function desconectar() {
    if (!confirmarSaida) return setConfirmarSaida(true)
    setCarregando(true)
    try {
      const r = await funcao('bela-whatsapp', { acao: 'desconectar' })
      if (!r.ok) setErro(erroWhatsapp(r.erro))
      await recarregar()
    } finally {
      setCarregando(false)
      setConfirmarSaida(false)
    }
  }

  async function copiar() {
    if (!codigo) return
    try { await navigator.clipboard.writeText(codigo); setCopiado(true); setTimeout(() => setCopiado(false), 2000) } catch { /* sem permissão */ }
  }

  if (conectado) {
    return (
      <div className="space-y-4">
        <Aviso tipo="ok">WhatsApp conectado{studio.telefone_whatsapp ? `: ${telefoneBonito(studio.telefone_whatsapp)}` : ''}. A Bela já pode responder suas clientes.</Aviso>
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        <Botao onClick={aoConcluir} className="w-full">{rotuloBotao}</Botao>
        {edicao && (
          <Botao variante="perigo" onClick={desconectar} carregando={carregando} className="w-full">
            {confirmarSaida ? 'Tocar de novo para desconectar' : 'Desconectar o WhatsApp'}
          </Botao>
        )}
      </div>
    )
  }

  const codigoBonito = codigo && codigo.length === 8 ? `${codigo.slice(0, 4)}-${codigo.slice(4)}` : codigo

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-1 rounded-full bg-nude-100 p-1">
        {([['codigo', 'Neste celular'], ['qr', 'No computador']] as const).map(([m, rot]) => (
          <button key={m} type="button" onClick={() => { setModo(m); setCodigo(null); setQr(null); setErro(null) }}
            className={cx('h-10 rounded-full text-sm font-semibold transition', modo === m ? 'bg-white text-vinho shadow-sm' : 'text-suave')}>
            {rot}
          </button>
        ))}
      </div>

      {modo === 'codigo' && !codigo && (
        <div className="space-y-3">
          <p className="text-suave">Digite o número do WhatsApp em que suas clientes chamam. Eu gero um código para você colar no WhatsApp.</p>
          <input value={numero} onChange={(e) => setNumero(e.target.value)} inputMode="tel" placeholder="69 99999-0000"
            className="h-12 w-full rounded-2xl bg-white px-4 text-[17px] outline-none ring-1 ring-linha focus:ring-vinho/40" />
        </div>
      )}

      {modo === 'qr' && !qr && (
        <p className="text-suave">Abra esta página no computador e aponte a câmera do WhatsApp do celular para o QR code.</p>
      )}

      {codigo && (
        <div className="rounded-3xl border border-linha bg-superficie p-5 text-center">
          <p className="text-sm text-suave">Seu código</p>
          <button type="button" onClick={copiar} className="mt-1 font-mono text-4xl font-bold tracking-[0.12em] text-vinho">{codigoBonito}</button>
          <p className="mt-1 text-xs text-suave">{copiado ? 'Copiado!' : 'Toque no código para copiar'}</p>
          <ol className="mt-4 list-decimal space-y-1 pl-5 text-left text-sm text-suave">
            <li>Abra o <b>WhatsApp</b> e vá em <b>Aparelhos conectados</b> (no iPhone, em Configurações; no Android, no menu ⋮).</li>
            <li>Toque em <b>Conectar aparelho</b> e depois em <b>Conectar com número de telefone</b>.</li>
            <li>Digite o código acima. Pronto: aqui atualiza sozinho.</li>
          </ol>
        </div>
      )}

      {qr && (
        <div className="rounded-3xl border border-linha bg-white p-5 text-center">
          <img src={qr.startsWith('data:') ? qr : `data:image/png;base64,${qr}`} alt="QR code do WhatsApp" className="mx-auto w-64 max-w-full" />
          <ol className="mt-4 list-decimal space-y-1 pl-5 text-left text-sm text-suave">
            <li>No celular, abra o <b>WhatsApp</b> → <b>Aparelhos conectados</b> → <b>Conectar aparelho</b>.</li>
            <li>Aponte a câmera para este QR code. Aqui atualiza sozinho quando conectar.</li>
          </ol>
        </div>
      )}

      {esperando && (
        <p className="flex items-center justify-center gap-2 text-sm text-suave"><Spinner pequeno /> esperando você conectar…</p>
      )}
      {erro && <Aviso tipo="erro">{erro}</Aviso>}

      <Botao onClick={gerar} carregando={carregando} className="w-full">
        {esperando ? 'Gerar outro' : modo === 'codigo' ? 'Gerar código' : 'Mostrar QR code'}
      </Botao>
      <p className="text-center text-xs text-suave">Suas conversas continuam aparecendo no seu celular normalmente.</p>
      <Botao variante="fantasma" onClick={aoConcluir} className="w-full">{edicao ? 'Voltar' : 'Conectar depois'}</Botao>
    </div>
  )
}

type Fala = { de: 'cliente' | 'bela' | 'sistema'; texto?: string; foto?: string }

const ERROS_TESTE: Record<string, string> = {
  sem_login: 'Sua sessão expirou. Entre de novo.',
  muitas_mensagens: 'Muitas mensagens seguidas. Espere uns minutos e tente de novo.',
  n8n_nao_configurado: 'O teste ainda não foi ligado pela equipe da Bela.',
  n8n_indisponivel: 'A Bela não respondeu agora. Tente de novo em instantes.',
}

const novaSessao = () => (crypto.randomUUID?.() ?? String(Date.now())).slice(0, 36)

/** Chat de teste: a profissional fala como cliente. Usa o mesmo prompt do WhatsApp, mas nada é gravado. */
function ChatTeste({ nomeStudio }: { nomeStudio: string }) {
  const [falas, setFalas] = useState<Fala[]>([])
  const [texto, setTexto] = useState('')
  const [esperando, setEsperando] = useState(false)
  const [sessao, setSessao] = useState(novaSessao)
  const fim = useRef<HTMLDivElement>(null)

  useEffect(() => { fim.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }) }, [falas, esperando])

  async function enviar(e?: FormEvent, sugestao?: string) {
    e?.preventDefault()
    const msg = (sugestao ?? texto).trim()
    if (!msg || esperando) return
    setTexto('')
    setFalas((f) => [...f, { de: 'cliente', texto: msg }])
    setEsperando(true)
    try {
      const data = await funcao<{ baloes?: string[]; fotos?: string[]; acoes?: { descricao: string }[] }>(
        'bela-testar', { mensagem: msg, sessao })
      const erro = data.ok ? null : (data.erro ?? 'n8n_indisponivel')
      if (erro) {
        setFalas((f) => [...f, { de: 'sistema', texto: ERROS_TESTE[erro] ?? 'Não consegui falar com a Bela agora.' }])
      } else {
        const novas: Fala[] = [
          ...(data.baloes ?? []).map((t: string) => ({ de: 'bela' as const, texto: t })),
          ...(data.fotos ?? []).map((u: string) => ({ de: 'bela' as const, foto: u })),
          ...(data.acoes ?? []).map((a: { descricao: string }) => ({ de: 'sistema' as const, texto: `${a.descricao} (no teste nada é gravado)` })),
        ]
        setFalas((f) => [...f, ...novas])
      }
    } finally {
      setEsperando(false)
    }
  }

  function recomecar() {
    setFalas([])
    setSessao(novaSessao())
  }

  const sugestoes = ['Oi! Quanto é o alongamento?', 'Tem horário amanhã à tarde?', 'Vocês atendem sábado?']

  return (
    <div className="overflow-hidden rounded-3xl border border-linha bg-[#efe7dd]">
      <div className="flex items-center gap-3 bg-vinho px-4 py-3 text-[#fbeee8]">
        <img src="/bela/avatar.webp" alt="" width={40} height={40} className="h-10 w-10 rounded-full object-cover ring-2 ring-white/20" />
        <div className="flex-1 leading-tight">
          <p className="font-semibold">Bela</p>
          <p className="text-xs text-[#fbeee8]/65">{esperando ? 'digitando…' : `secretária do ${nomeStudio}`}</p>
        </div>
        {falas.length > 0 && (
          <button type="button" onClick={recomecar} className="rounded-full px-3 py-1 text-xs text-[#fbeee8]/80 ring-1 ring-white/25 active:bg-white/10">
            Recomeçar
          </button>
        )}
      </div>

      <div className="flex max-h-[420px] min-h-[260px] flex-col gap-2 overflow-y-auto p-4">
        {falas.length === 0 && (
          <div className="my-auto space-y-3 text-center">
            <p className="text-sm text-suave">Fale com a Bela como se fosse uma cliente. Ela usa seus serviços, preços e horários de verdade.</p>
            <div className="flex flex-wrap justify-center gap-2">
              {sugestoes.map((s) => (
                <button key={s} type="button" onClick={() => enviar(undefined, s)}
                  className="rounded-full bg-white px-3 py-1.5 text-sm shadow-sm active:scale-[0.98]">{s}</button>
              ))}
            </div>
          </div>
        )}
        {falas.map((f, i) => f.de === 'sistema' ? (
          <p key={i} className="mx-auto max-w-[90%] rounded-xl bg-[#fbeee8] px-3 py-1.5 text-center text-xs text-vinho/80">🧪 {f.texto}</p>
        ) : f.foto ? (
          <img key={i} src={f.foto} alt="foto de trabalho" className="max-w-[60%] rounded-2xl rounded-tl-sm shadow-sm" />
        ) : (
          <div key={i} className={cx('max-w-[85%] whitespace-pre-line rounded-2xl px-3.5 py-2.5 text-[15px] shadow-sm',
            f.de === 'cliente' ? 'self-end rounded-tr-sm bg-[#f9dccf]' : 'rounded-tl-sm bg-white')}>
            {f.texto!.split(/(\*[^*\n]+\*)/g).map((p, k) => p.startsWith('*') && p.endsWith('*') && p.length > 2
              ? <b key={k}>{p.slice(1, -1)}</b> : <span key={k}>{p}</span>)}
          </div>
        ))}
        {esperando && (
          <div className="flex w-14 items-center justify-center gap-1 rounded-2xl rounded-tl-sm bg-white px-3 py-3 shadow-sm">
            {[0, 1, 2].map((k) => <span key={k} className="h-1.5 w-1.5 animate-bounce rounded-full bg-vinho/40" style={{ animationDelay: `${k * 120}ms` }} />)}
          </div>
        )}
        <div ref={fim} />
      </div>

      <form onSubmit={enviar} className="flex items-center gap-2 border-t border-black/5 bg-[#f6f0e9] p-2">
        <input value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={800} placeholder="Escreva como cliente…"
          className="h-11 flex-1 rounded-full bg-white px-4 text-[15px] outline-none ring-1 ring-linha focus:ring-vinho/40" />
        <button type="submit" disabled={!texto.trim() || esperando} aria-label="Enviar"
          className="grid h-11 w-11 place-items-center rounded-full bg-vinho text-[#fbeee8] disabled:opacity-40">
          <IconeSeta />
        </button>
      </form>
    </div>
  )
}

/** Etapa 8. Testar a Bela (chat de teste) e ativar. */
export function EtapaTestar({ aoConcluir, edicao }: EtapaProps) {
  const { studio, recarregar } = useStudioPronto()
  const [ativando, setAtivando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const ativa = studio.status !== 'configurando'
  // Sem WhatsApp a Bela não tem por onde atender, e o teste começaria a contar à toa
  const conectado = studio.evolution_status === 'conectado'

  async function ativar() {
    setAtivando(true)
    setErro(null)
    try {
      await rpc('bela_ativar', { p_studio: studio.id })
      await recarregar()
      aoConcluir()
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setAtivando(false)
    }
  }

  return (
    <div className="space-y-4">
      <ChatTeste nomeStudio={studio.nome_studio || 'seu studio'} />
      {ativa ? (
        <>
          <Aviso tipo="ok">A Bela está ativada{studio.trial_ate ? `, em teste até ${dataCurta(studio.trial_ate)}` : ''}.</Aviso>
          <Botao onClick={aoConcluir} className="w-full">Continuar</Botao>
        </>
      ) : (
        <>
          {erro && <Aviso tipo="erro">{erro}</Aviso>}
          {!conectado && (
            <Aviso>Conecte seu WhatsApp para me ativar: é por ele que eu respondo suas clientes.{' '}
              {edicao
                ? <Link to="/configuracoes/whatsapp" className="font-semibold underline">Conectar agora</Link>
                : <>Volte uma etapa (seta no topo) para conectar.</>}
            </Aviso>
          )}
          <Botao onClick={ativar} carregando={ativando} disabled={!conectado} className="w-full">Ativar a Bela</Botao>
          <Botao variante="fantasma" onClick={aoConcluir} className="w-full">Ativar depois</Botao>
        </>
      )}
    </div>
  )
}

/** Etapa 9 */
export function EtapaInstalar({ aoConcluir, rotuloBotao }: EtapaProps) {
  const ios = ehIOS()
  return (
    <div className="space-y-4">
      <p className="text-suave">Deixe a Bela na tela do seu celular, como um aplicativo.</p>
      <div className={`rounded-3xl border bg-superficie p-4 ${ios ? 'border-rose-300' : 'border-linha'}`}>
        <h3 className="mb-2 font-medium">iPhone</h3>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-suave">
          <li>Abra este site no <b>Safari</b>.</li>
          <li>Toque em <b>Compartilhar</b> (o quadrado com a seta para cima).</li>
          <li>Escolha <b>Adicionar à Tela de Início</b>.</li>
        </ol>
      </div>
      <div className={`rounded-3xl border bg-superficie p-4 ${!ios ? 'border-rose-300' : 'border-linha'}`}>
        <h3 className="mb-2 font-medium">Android</h3>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-suave">
          <li>Abra este site no <b>Chrome</b>.</li>
          <li>Toque em <b>Instalar</b> no aviso que aparece (ou no menu ⋮ → <b>Instalar app</b>).</li>
        </ol>
      </div>
      <Botao onClick={aoConcluir} className="w-full">{rotuloBotao}</Botao>
    </div>
  )
}
