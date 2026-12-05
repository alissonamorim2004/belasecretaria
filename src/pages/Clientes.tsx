import { useEffect, useState } from 'react'
import { AreaTexto, Aviso, Botao, Campo, Entrada, Gaveta, PontoStatus, Spinner, Titulo, Vazio } from '../components/ui'
import { supabase } from '../lib/supabase'
import { dataCurta, dataRelativa, local } from '../lib/tempo'
import { SELECT_AGENDAMENTO, STATUS_INFO, type Agendamento, type Cliente, type Studio } from '../lib/tipos'
import { linkWhatsapp, nomeServicos, reais, soDigitos, telefoneBonito } from '../lib/util'
import { useStudioPronto } from '../state/studio'

export default function Clientes() {
  const { studio } = useStudioPronto()
  const [busca, setBusca] = useState('')
  const [lista, setLista] = useState<Cliente[] | null>(null)
  const [aberta, setAberta] = useState<Cliente | null>(null)

  useEffect(() => {
    const t = setTimeout(async () => {
      let q = supabase.from('clientes').select('*').eq('studio_id', studio.id).order('nome', { nullsFirst: false }).limit(200)
      const b = busca.trim()
      if (b) {
        const d = soDigitos(b)
        q = d.length >= 3 ? q.ilike('telefone', `%${d}%`) : q.ilike('nome', `%${b}%`)
      }
      const { data } = await q
      setLista((data as Cliente[]) ?? [])
    }, 200)
    return () => clearTimeout(t)
  }, [busca, studio.id])

  return (
    <div>
      <Titulo>Clientes</Titulo>
      <Entrada placeholder="Buscar por nome ou telefone" value={busca} onChange={(e) => setBusca(e.target.value)} className="mb-4" />
      {lista === null ? <Spinner /> : lista.length === 0 ? (
        <Vazio>{busca ? 'Ninguém encontrado.' : 'Suas clientes aparecem aqui quando forem agendadas.'}</Vazio>
      ) : (
        <div className="divide-y divide-linha overflow-hidden rounded-3xl border border-linha bg-superficie">
          {lista.map((c) => (
            <button key={c.id} onClick={() => setAberta(c)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left active:bg-nude-100">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-nude-100 font-serif text-lg text-rose-600">
                {(c.nome || '?').charAt(0).toUpperCase()}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{c.nome || 'Sem nome'}</span>
                <span className="block text-sm text-suave">{telefoneBonito(c.telefone)}</span>
              </span>
              {c.proxima_manutencao && <span className="text-xs text-suave">manut. {dataCurta(c.proxima_manutencao).slice(0, 5)}</span>}
            </button>
          ))}
        </div>
      )}
      <Gaveta aberta={!!aberta} onFechar={() => setAberta(null)} titulo="Ficha da cliente">
        {aberta && <Ficha studio={studio} cliente={aberta}
          aoSalvar={(c) => { setLista((l) => l?.map((x) => (x.id === c.id ? c : x)) ?? null); setAberta(null) }} />}
      </Gaveta>
    </div>
  )
}

function Ficha({ studio, cliente, aoSalvar }: { studio: Studio; cliente: Cliente; aoSalvar: (c: Cliente) => void }) {
  const [nome, setNome] = useState(cliente.nome ?? '')
  const [obs, setObs] = useState(cliente.observacoes ?? '')
  const [historico, setHistorico] = useState<Agendamento[] | null>(null)
  const [ultimoServico, setUltimoServico] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  useEffect(() => {
    supabase.from('agendamentos').select(SELECT_AGENDAMENTO).eq('cliente_id', cliente.id)
      .order('inicio', { ascending: false }).limit(30)
      .then(({ data }) => setHistorico((data as unknown as Agendamento[]) ?? []))
    if (cliente.ultimo_servico_id) {
      supabase.from('servicos').select('nome').eq('id', cliente.ultimo_servico_id).single()
        .then(({ data }) => setUltimoServico((data as { nome: string } | null)?.nome ?? null))
    }
  }, [cliente.id, cliente.ultimo_servico_id])

  async function salvar() {
    setSalvando(true)
    setErro(null)
    const campos = { nome: nome.trim() || null, observacoes: obs.trim() || null }
    const { error } = await supabase.from('clientes').update(campos).eq('id', cliente.id)
    setSalvando(false)
    if (error) return setErro(error.message)
    aoSalvar({ ...cliente, ...campos })
  }

  const tz = studio.timezone
  return (
    <div className="space-y-4">
      <Campo rotulo="Nome"><Entrada value={nome} onChange={(e) => setNome(e.target.value)} /></Campo>
      <a href={linkWhatsapp(cliente.telefone)} target="_blank" rel="noreferrer"
        className="flex h-12 items-center justify-center rounded-2xl bg-[#25d366] font-medium text-white">
        Chamar no WhatsApp · {telefoneBonito(cliente.telefone)}
      </a>
      <div className="grid grid-cols-2 gap-3 text-sm">
        <div className="rounded-2xl bg-superficie p-3">
          <p className="text-suave">Último serviço</p>
          <p className="font-medium">{ultimoServico ?? '—'}</p>
          <p className="text-xs text-suave">{dataCurta(cliente.ultimo_atendimento)}</p>
        </div>
        <div className="rounded-2xl bg-superficie p-3">
          <p className="text-suave">Próxima manutenção</p>
          <p className="font-medium">{dataCurta(cliente.proxima_manutencao)}</p>
        </div>
      </div>
      <Campo rotulo="Observações" dica="Alergias, preferências... A Bela também lê isso.">
        <AreaTexto rows={3} value={obs} onChange={(e) => setObs(e.target.value)} />
      </Campo>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      <Botao onClick={salvar} carregando={salvando} className="w-full">Salvar</Botao>

      <div>
        <h3 className="mb-2 font-serif text-xl font-semibold">Histórico</h3>
        {historico === null ? <Spinner /> : historico.length === 0 ? <p className="text-sm text-suave">Nenhum atendimento ainda.</p> : (
          <ul className="space-y-1.5">
            {historico.map((a) => {
              const l = local(a.inicio, tz)
              return (
                <li key={a.id} className="flex items-center gap-2.5 rounded-xl bg-superficie px-3 py-2 text-sm">
                  <PontoStatus cor={STATUS_INFO[a.status].cor} />
                  <span className="w-24 text-suave">{dataRelativa(l.data, tz)}</span>
                  <span className="flex-1 truncate">{nomeServicos(a)}</span>
                  <span className="text-suave">{reais(a.valor_total)}</span>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}
