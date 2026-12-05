import { useEffect, useState } from 'react'
import { AreaTexto, Aviso, Botao, Campo, Chip, Entrada } from '../../components/ui'
import { rpc, supabase, type RpcResult } from '../../lib/supabase'
import { duracaoBonita } from '../../lib/tempo'
import type { Cliente, Servico, Studio } from '../../lib/tipos'
import { reais, soDigitos, telefoneBonito, telefoneE164 } from '../../lib/util'
import EscolherHorario from './EscolherHorario'

export interface ClienteEscolhida { nome: string; telefone: string }

export function BuscarCliente({ studioId, valor, onChange }: {
  studioId: string; valor: ClienteEscolhida | null; onChange: (c: ClienteEscolhida | null) => void
}) {
  const [busca, setBusca] = useState('')
  const [achadas, setAchadas] = useState<Cliente[]>([])
  const [nova, setNova] = useState(false)
  const [nome, setNome] = useState('')
  const [tel, setTel] = useState('')

  useEffect(() => {
    const q = busca.trim()
    if (q.length < 2) { setAchadas([]); return }
    const t = setTimeout(async () => {
      const dig = soDigitos(q)
      let query = supabase.from('clientes').select('*').eq('studio_id', studioId).limit(6)
      query = dig.length >= 3 ? query.ilike('telefone', `%${dig}%`) : query.ilike('nome', `%${q}%`)
      const { data } = await query
      setAchadas((data as Cliente[]) ?? [])
    }, 250)
    return () => clearTimeout(t)
  }, [busca, studioId])

  useEffect(() => {
    if (!nova) return
    const e164 = telefoneE164(tel)
    onChange(e164 && nome.trim() ? { nome: nome.trim(), telefone: e164 } : null)
  }, [nova, nome, tel]) // eslint-disable-line react-hooks/exhaustive-deps

  if (valor && !nova) {
    return (
      <div className="flex items-center justify-between rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3">
        <div>
          <p className="font-medium">{valor.nome || 'Sem nome'}</p>
          <p className="text-sm text-suave">{telefoneBonito(valor.telefone)}</p>
        </div>
        <button type="button" className="text-sm text-rose-600" onClick={() => { onChange(null); setBusca('') }}>Trocar</button>
      </div>
    )
  }

  if (nova) {
    return (
      <div className="space-y-3">
        <Entrada placeholder="Nome da cliente" value={nome} onChange={(e) => setNome(e.target.value)} autoFocus />
        <Entrada placeholder="WhatsApp com DDD" inputMode="tel" value={tel} onChange={(e) => setTel(e.target.value)} />
        {tel && !telefoneE164(tel) && <p className="text-xs text-[#b4473d]">Use DDD + número, ex.: (69) 99999-0000</p>}
        <button type="button" className="text-sm text-suave" onClick={() => { setNova(false); onChange(null) }}>Buscar cliente</button>
      </div>
    )
  }

  return (
    <div className="space-y-2">
      <Entrada placeholder="Buscar por nome ou telefone" value={busca} onChange={(e) => setBusca(e.target.value)} />
      {achadas.map((c) => (
        <button key={c.id} type="button" onClick={() => onChange({ nome: c.nome ?? '', telefone: c.telefone })}
          className="flex w-full items-center justify-between rounded-2xl bg-superficie px-4 py-3 text-left active:bg-nude-100">
          <span className="font-medium">{c.nome || 'Sem nome'}</span>
          <span className="text-sm text-suave">{telefoneBonito(c.telefone)}</span>
        </button>
      ))}
      <button type="button" className="text-sm text-rose-600" onClick={() => { setNova(true); setNome(busca.trim()) }}>
        + Nova cliente
      </button>
    </div>
  )
}

export function EscolherServicos({ servicos, valor, onChange }: {
  servicos: Servico[]; valor: string[]; onChange: (ids: string[]) => void
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {servicos.map((s) => (
        <Chip key={s.id} ativo={valor.includes(s.id)}
          onClick={() => onChange(valor.includes(s.id) ? valor.filter((x) => x !== s.id) : [...valor, s.id])}>
          {s.nome}
        </Chip>
      ))}
    </div>
  )
}

export default function NovoAgendamento({ studio, servicos, dataInicial, aoSalvar }: {
  studio: Studio; servicos: Servico[]; dataInicial: string; aoSalvar: () => void
}) {
  const [cliente, setCliente] = useState<ClienteEscolhida | null>(null)
  const [escolhidos, setEscolhidos] = useState<string[]>([])
  const [data, setData] = useState(dataInicial)
  const [inicio, setInicio] = useState<string | null>(null)
  const [obs, setObs] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  const sel = servicos.filter((s) => escolhidos.includes(s.id))
  const total = sel.reduce((t, s) => t + Number(s.preco), 0)
  const dur = sel.reduce((t, s) => t + s.duracao_min, 0)

  async function salvar() {
    if (!cliente) return setErro('Escolha a cliente.')
    if (!escolhidos.length) return setErro('Escolha o serviço.')
    if (!inicio) return setErro('Escolha o horário.')
    setSalvando(true)
    setErro(null)
    try {
      const r = await rpc<RpcResult>('bela_agendar', {
        p_studio: studio.id, p_telefone: cliente.telefone, p_nome: cliente.nome,
        p_servicos: escolhidos, p_inicio: inicio, p_origem: 'manual', p_observacao: obs || null,
      })
      if (!r.ok) throw new Error(r.erro === 'horario_ocupado' ? 'Esse horário bate com outro agendamento.' : r.erro)
      aoSalvar()
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setSalvando(false)
    }
  }

  return (
    <div className="space-y-5">
      <Campo rotulo="Cliente"><BuscarCliente studioId={studio.id} valor={cliente} onChange={setCliente} /></Campo>
      <div>
        <p className="mb-1.5 text-sm font-medium">Serviços</p>
        <EscolherServicos servicos={servicos} valor={escolhidos} onChange={(v) => { setEscolhidos(v); setInicio(null) }} />
        {sel.length > 0 && <p className="mt-2 text-sm text-suave">{duracaoBonita(dur)} · {reais(total)}</p>}
      </div>
      <div>
        <p className="mb-1.5 text-sm font-medium">Horário</p>
        <EscolherHorario studio={studio} servicos={escolhidos} data={data} onData={setData} valor={inicio} onChange={setInicio} />
      </div>
      <Campo rotulo="Observação (opcional)">
        <AreaTexto rows={2} className="min-h-0" value={obs} onChange={(e) => setObs(e.target.value)} />
      </Campo>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      <Botao onClick={salvar} carregando={salvando} className="w-full">Agendar</Botao>
    </div>
  )
}
