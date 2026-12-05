import { useMemo, useState } from 'react'
import { Aviso, Gaveta, PontoStatus, Spinner } from '../../components/ui'
import { supabase } from '../../lib/supabase'
import { DIAS_CURTOS, dataBonita, dataRelativa, hhmm, hoje, horaParaMinutos, inicioSemana, local, somaDias } from '../../lib/tempo'
import { STATUS_INFO, type Agendamento, type Bloqueio, type Faixa, type Studio } from '../../lib/tipos'
import { nomeCliente, nomeServicos } from '../../lib/util'
import { useStudioPronto } from '../../state/studio'
import Bloquear from './Bloquear'
import { useAgenda, useExpediente, useServicos } from './dados'
import DetalheAgendamento from './DetalheAgendamento'
import LancamentoRapido from './LancamentoRapido'
import NovoAgendamento from './NovoAgendamento'

type Gav = null | 'novo' | 'bloquear' | 'rapido' | { ag: Agendamento } | { bloqueio: Bloqueio }
const PX_MIN = 1.3 // altura por minuto na visão do dia

export default function Agenda() {
  const { studio } = useStudioPronto()
  const [visao, setVisao] = useState<'dia' | 'semana'>('dia')
  const [data, setData] = useState(hoje(studio.timezone))
  const [gaveta, setGaveta] = useState<Gav>(null)
  const servicos = useServicos(studio.id)
  const faixas = useExpediente(studio.id)

  const de = visao === 'dia' ? data : inicioSemana(data)
  const ate = visao === 'dia' ? data : somaDias(de, 6)
  const { agendamentos, bloqueios, carregando, erro, recarregar } = useAgenda(studio, de, ate)

  const fechar = () => setGaveta(null)
  const mudou = () => { fechar(); void recarregar() }

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <h1 className="font-serif text-[2rem] font-semibold">Agenda</h1>
        <div className="flex rounded-full bg-nude-100 p-1 text-sm">
          {(['dia', 'semana'] as const).map((v) => (
            <button key={v} onClick={() => setVisao(v)}
              className={`rounded-full px-4 py-1.5 font-medium ${visao === v ? 'bg-superficie shadow-sm' : 'text-suave'}`}>
              {v === 'dia' ? 'Dia' : 'Semana'}
            </button>
          ))}
        </div>
      </div>

      <div className="mb-4 flex items-center gap-2">
        <button aria-label="Anterior" onClick={() => setData(somaDias(data, visao === 'dia' ? -1 : -7))}
          className="grid h-11 w-11 place-items-center rounded-full bg-superficie text-xl">‹</button>
        <button onClick={() => setData(hoje(studio.timezone))} className="flex-1 text-center">
          <span className="block font-medium">
            {visao === 'dia' ? dataRelativa(data, studio.timezone) : `${dataBonita(de)} – ${dataBonita(ate)}`}
          </span>
          {visao === 'dia' && dataRelativa(data, studio.timezone) !== dataBonita(data) && (
            <span className="text-xs text-suave">{dataBonita(data)}</span>
          )}
        </button>
        <button aria-label="Próximo" onClick={() => setData(somaDias(data, visao === 'dia' ? 1 : 7))}
          className="grid h-11 w-11 place-items-center rounded-full bg-superficie text-xl">›</button>
      </div>

      <div className="mb-4 flex gap-2 overflow-x-auto pb-1 text-sm">
        <button onClick={() => setGaveta('rapido')} className="shrink-0 rounded-full border border-linha bg-superficie px-3.5 py-2">⚡ Lançamento rápido</button>
        <button onClick={() => setGaveta('bloquear')} className="shrink-0 rounded-full border border-linha bg-superficie px-3.5 py-2">⛔ Bloquear período</button>
      </div>

      <Legenda />

      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {carregando ? <div className="py-10 text-center"><Spinner /></div> : visao === 'dia' ? (
        <VisaoDia studio={studio} data={data} agendamentos={agendamentos} bloqueios={bloqueios}
          faixas={faixas.filter((f) => f.dia_semana === new Date(data + 'T12:00:00Z').getUTCDay())}
          abrir={(ag) => setGaveta({ ag })} abrirBloqueio={(b) => setGaveta({ bloqueio: b })} />
      ) : (
        <VisaoSemana studio={studio} de={de} agendamentos={agendamentos} bloqueios={bloqueios}
          abrir={(ag) => setGaveta({ ag })} irPara={(d) => { setData(d); setVisao('dia') }} />
      )}

      <button onClick={() => setGaveta('novo')} aria-label="Novo agendamento"
        className="fixed bottom-24 right-5 z-30 grid h-16 w-16 place-items-center rounded-full bg-rose-500 text-3xl text-white shadow-lg shadow-rose-300/50 active:bg-rose-600">+</button>

      <Gaveta aberta={gaveta === 'novo'} onFechar={fechar} titulo="Novo agendamento">
        <NovoAgendamento studio={studio} servicos={servicos} dataInicial={data} aoSalvar={mudou} />
      </Gaveta>
      <Gaveta aberta={gaveta === 'bloquear'} onFechar={fechar} titulo="Bloquear período">
        <Bloquear studio={studio} dataInicial={data} aoSalvar={mudou} />
      </Gaveta>
      <Gaveta aberta={gaveta === 'rapido'} onFechar={() => { fechar(); void recarregar() }} titulo="Lançamento rápido">
        <LancamentoRapido studio={studio} servicos={servicos} dataInicial={data} aoMudar={() => void recarregar()} />
      </Gaveta>
      <Gaveta aberta={typeof gaveta === 'object' && gaveta !== null && 'ag' in gaveta} onFechar={fechar} titulo="Agendamento">
        {typeof gaveta === 'object' && gaveta && 'ag' in gaveta && (
          <DetalheAgendamento studio={studio} ag={gaveta.ag} aoMudar={mudou} />
        )}
      </Gaveta>
      <Gaveta aberta={typeof gaveta === 'object' && gaveta !== null && 'bloqueio' in gaveta} onFechar={fechar} titulo="Período bloqueado">
        {typeof gaveta === 'object' && gaveta && 'bloqueio' in gaveta && (
          <DetalheBloqueio studio={studio} b={gaveta.bloqueio} aoMudar={mudou} />
        )}
      </Gaveta>
    </div>
  )
}

function Legenda() {
  const itens = (['agendado', 'confirmado', 'pendente_sinal', 'concluido', 'faltou'] as const)
  return (
    <div className="mb-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-suave">
      {itens.map((s) => (
        <span key={s} className="inline-flex items-center gap-1.5"><PontoStatus cor={STATUS_INFO[s].cor} />{STATUS_INFO[s].nome}</span>
      ))}
    </div>
  )
}

function VisaoDia({ studio, data, agendamentos, bloqueios, faixas, abrir, abrirBloqueio }: {
  studio: Studio; data: string; agendamentos: Agendamento[]; bloqueios: Bloqueio[]; faixas: Faixa[]
  abrir: (a: Agendamento) => void; abrirBloqueio: (b: Bloqueio) => void
}) {
  const tz = studio.timezone
  // minutos do dia; bloqueios que começam/terminam em outro dia são cortados
  const minDe = (iso: string) => {
    const l = local(iso, tz)
    if (l.data < data) return 0
    if (l.data > data) return 24 * 60
    return l.minutos
  }

  const { ini, fim } = useMemo(() => {
    const mins = [
      ...faixas.flatMap((f) => [horaParaMinutos(hhmm(f.inicio)), horaParaMinutos(hhmm(f.fim))]),
      ...agendamentos.flatMap((a) => [local(a.inicio, tz).minutos, local(a.fim, tz).minutos]),
    ]
    if (!mins.length) return { ini: 8 * 60, fim: 18 * 60 }
    return { ini: Math.floor(Math.min(...mins) / 60) * 60, fim: Math.ceil(Math.max(...mins) / 60) * 60 }
  }, [faixas, agendamentos, tz])

  const altura = (fim - ini) * PX_MIN
  const horas = Array.from({ length: (fim - ini) / 60 + 1 }, (_, i) => ini + i * 60)
  const agora = local(new Date(), tz)

  if (!faixas.length && !agendamentos.length && !bloqueios.length) {
    return <div className="rounded-3xl border border-dashed border-linha px-5 py-10 text-center text-suave">Dia fechado. Nada agendado.</div>
  }

  return (
    <div className="relative rounded-3xl border border-linha bg-superficie py-3 pl-14 pr-3" style={{ height: altura + 24 }}>
      {/* fora do expediente */}
      <div className="absolute inset-y-3 left-14 right-3">
        <div className="absolute inset-0 rounded-xl bg-nude-100/70" />
        {faixas.map((f) => {
          const a = horaParaMinutos(hhmm(f.inicio))
          const b = horaParaMinutos(hhmm(f.fim))
          return <div key={f.id ?? f.inicio} className="absolute inset-x-0 bg-superficie" style={{ top: (a - ini) * PX_MIN, height: (b - a) * PX_MIN }} />
        })}
      </div>
      {horas.map((h) => (
        <div key={h} className="absolute left-0 right-3 flex items-center" style={{ top: 12 + (h - ini) * PX_MIN - 7 }}>
          <span className="w-12 pr-2 text-right text-[11px] text-suave">{String(h / 60).padStart(2, '0')}h</span>
          <span className="h-px flex-1 bg-linha" />
        </div>
      ))}
      {agora.data === data && agora.minutos >= ini && agora.minutos <= fim && (
        <div className="absolute left-12 right-3 z-20 h-0.5 bg-rose-400" style={{ top: 12 + (agora.minutos - ini) * PX_MIN }}>
          <span className="absolute -left-1 -top-1 h-2.5 w-2.5 rounded-full bg-rose-400" />
        </div>
      )}
      <div className="relative h-full">
        {bloqueios.map((b) => {
          const a = Math.max(minDe(b.inicio), ini)
          const z = Math.min(minDe(b.fim), fim)
          if (z <= a) return null
          return (
            <button key={b.id} onClick={() => abrirBloqueio(b)}
              className="hachurado absolute inset-x-0 z-0 overflow-hidden rounded-xl border border-nude-300 px-2 py-1 text-left text-xs text-suave"
              style={{ top: (a - ini) * PX_MIN, height: (z - a) * PX_MIN }}>
              ⛔ {b.motivo || 'Bloqueado'}
            </button>
          )
        })}
        {agendamentos.map((ag) => {
          const a = local(ag.inicio, tz).minutos
          const z = local(ag.fim, tz).minutos
          const info = STATUS_INFO[ag.status]
          const h = Math.max((z - a) * PX_MIN, 34)
          return (
            <button key={ag.id} onClick={() => abrir(ag)}
              className="absolute inset-x-0 z-10 overflow-hidden rounded-xl border-l-4 bg-white px-3 py-1.5 text-left shadow-sm ring-1 ring-linha active:bg-nude-100"
              style={{ top: (a - ini) * PX_MIN, height: h, borderLeftColor: info.cor, opacity: ag.status === 'faltou' ? 0.6 : 1 }}>
              <span className="block truncate text-sm font-medium">
                {local(ag.inicio, tz).hora} · {nomeCliente(ag)}
              </span>
              {h > 44 && <span className="block truncate text-xs text-suave">{nomeServicos(ag)}</span>}
            </button>
          )
        })}
      </div>
    </div>
  )
}

function VisaoSemana({ studio, de, agendamentos, bloqueios, abrir, irPara }: {
  studio: Studio; de: string; agendamentos: Agendamento[]; bloqueios: Bloqueio[]
  abrir: (a: Agendamento) => void; irPara: (d: string) => void
}) {
  const tz = studio.timezone
  const h = hoje(tz)
  return (
    <div className="space-y-3">
      {Array.from({ length: 7 }, (_, i) => somaDias(de, i)).map((d) => {
        const doDia = agendamentos.filter((a) => local(a.inicio, tz).data === d)
        const bloqueado = bloqueios.some((b) => local(b.inicio, tz).data <= d && local(b.fim, tz).data >= d)
        const [, , dd] = d.split('-')
        return (
          <div key={d} className={`rounded-3xl border bg-superficie p-3 ${d === h ? 'border-rose-300' : 'border-linha'}`}>
            <button onClick={() => irPara(d)} className="mb-1 flex w-full items-baseline gap-2 text-left">
              <span className="font-serif text-2xl font-semibold">{Number(dd)}</span>
              <span className="text-sm text-suave">{DIAS_CURTOS[new Date(d + 'T12:00:00Z').getUTCDay()]}</span>
              {bloqueado && <span className="text-xs text-suave">· tem bloqueio</span>}
              <span className="ml-auto text-xs text-suave">{doDia.length ? `${doDia.length} horário${doDia.length > 1 ? 's' : ''}` : 'livre'}</span>
            </button>
            {doDia.map((ag) => (
              <button key={ag.id} onClick={() => abrir(ag)} className="flex w-full items-center gap-2.5 rounded-xl px-1 py-1.5 text-left text-sm active:bg-nude-100">
                <PontoStatus cor={STATUS_INFO[ag.status].cor} />
                <span className="w-11 text-suave">{local(ag.inicio, tz).hora}</span>
                <span className="truncate font-medium">{nomeCliente(ag)}</span>
                <span className="ml-auto truncate text-xs text-suave">{nomeServicos(ag)}</span>
              </button>
            ))}
          </div>
        )
      })}
    </div>
  )
}

function DetalheBloqueio({ studio, b, aoMudar }: { studio: Studio; b: Bloqueio; aoMudar: () => void }) {
  const [apagando, setApagando] = useState(false)
  const i = local(b.inicio, studio.timezone)
  const f = local(b.fim, studio.timezone)
  return (
    <div className="space-y-4">
      <p>{b.motivo || 'Sem motivo'}</p>
      <p className="text-suave">{dataBonita(i.data)} {i.hora} até {dataBonita(f.data)} {f.hora}</p>
      <button disabled={apagando}
        onClick={async () => { setApagando(true); await supabase.from('bloqueios').delete().eq('id', b.id); aoMudar() }}
        className="h-12 w-full rounded-2xl border border-[#f0d2ce] font-medium text-[#b4473d]">
        {apagando ? 'Removendo…' : 'Remover bloqueio'}
      </button>
    </div>
  )
}
