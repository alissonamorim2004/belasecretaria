import { useEffect, useRef, useState, type FormEvent } from 'react'
import { IconeSeta } from '../../components/icones'
import { Aviso, Botao, cx } from '../../components/ui'
import { rpc, supabase } from '../../lib/supabase'
import { dataCurta } from '../../lib/tempo'
import { ehIOS } from '../../lib/util'
import { useStudioPronto } from '../../state/studio'
import type { EtapaProps } from './etapas'

/** Etapa 7. A conexão com a Evolution entra na Fase 2. */
export function EtapaWhatsapp({ aoConcluir, rotuloBotao }: EtapaProps) {
  const { studio } = useStudioPronto()
  return (
    <div className="space-y-4">
      {studio.evolution_status === 'conectado' ? (
        <Aviso tipo="ok">WhatsApp conectado{studio.telefone_whatsapp ? `: ${studio.telefone_whatsapp}` : ''}.</Aviso>
      ) : (
        <Aviso>
          A conexão com o seu WhatsApp (código de pareamento no celular, QR code no computador) chega na próxima
          atualização. Você pode seguir e conectar depois em <b>Ajustes → WhatsApp</b>.
        </Aviso>
      )}
      <Botao onClick={aoConcluir} className="w-full">{rotuloBotao}</Botao>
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
      const { data, error } = await supabase.functions.invoke('bela-testar', { body: { mensagem: msg, sessao } })
      let erro = error ? 'n8n_indisponivel' : (data?.ok === false ? data.erro : null)
      if (error && 'context' in error) {
        try { erro = (await (error as { context: Response }).context.json()).erro ?? erro } catch { /* sem corpo */ }
      }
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
export function EtapaTestar({ aoConcluir }: EtapaProps) {
  const { studio, recarregar } = useStudioPronto()
  const [ativando, setAtivando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const ativa = studio.status !== 'configurando'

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
          <Botao onClick={ativar} carregando={ativando} className="w-full">Ativar a Bela</Botao>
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
