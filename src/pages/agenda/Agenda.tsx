import { useMemo, useState } from 'react'
import { IconeBloqueio, IconeMais, IconeRaio, IconeSeta } from '../../components/icones'
import { atraso, Aviso, Gaveta, PontoStatus, Spinner } from '../../components/ui'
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

  const semana = inicioSemana(data)
  const h0 = hoje(studio.timezone)
  const [anoM, mesM] = data.split('-').map(Number)
  const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro']

  return (
    <div>
      <div className="surgir mb-5 flex items-end justify-between gap-3">
        <div>
          <p className="rotulo-sobre text-rose-400">{MESES[mesM - 1]} {anoM}</p>
          <h1 className="mt-2 font-serif text-[2.5rem] leading-none tracking-[-0.02em]">Agenda</h1>
        </div>
        <div className="papel flex rounded-full p-1 text-sm ring-1 ring-linha">
          {(['dia', 'semana'] as const).map((v) => (
            <button key={v} onClick={() => setVisao(v)}
              className={`rounded-full px-4 py-1.5 font-semibold transition ${visao === v ? 'botao-vinho text-[#fff4ef]' : 'text-suave'}`}>
              {v === 'dia' ? 'Dia' : 'Semana'}
            </button>
          ))}
        </div>
      </div>

      {/* faixa da semana */}
      <div className="surgir mb-4 flex items-center gap-1" style={atraso(1)}>
        <button aria-label="Semana anterior" onClick={() => setData(somaDias(data, -7))}
          className="grid h-10 w-7 shrink-0 place-items-center text-suave"><IconeSeta dir="esquerda" /></button>
        <div className="grid flex-1 grid-cols-7 gap-1">
          {Array.from({ length: 7 }, (_, i) => somaDias(semana, i)).map((d) => {
            const sel = visao === 'dia' && d === data
            const ehHoje = d === h0
            return (
              <button key={d} onClick={() => { setData(d); setVisao('dia') }}
                className={`flex flex-col items-center rounded-2xl py-2 transition ${sel ? 'esmalte' : ehHoje ? 'papel ring-1 ring-rose-200' : 'active:bg-nude-100'}`}>
                <span className={`text-[10px] font-bold uppercase tracking-wider ${sel ? 'text-[#fbeee8]/70' : 'text-suave'}`}>{DIAS_CURTOS[new Date(d + 'T12:00:00Z').getUTCDay()].slice(0, 3)}</span>
                <span className="mt-0.5 font-serif text-[1.35rem] leading-none">{Number(d.slice(8))}</span>
                <span className={`mt-1 h-1 w-1 rounded-full ${ehHoje ? (sel ? 'bg-pessego' : 'bg-rose-400') : 'bg-transparent'}`} />
              </button>
            )
          })}
        </div>
        <button aria-label="Próxima semana" onClick={() => setData(somaDias(data, 7))}
          className="grid h-10 w-7 shrink-0 place-items-center text-suave"><IconeSeta /></button>
      </div>

      <div className="surgir mb-4 flex items-center justify-between gap-2" style={atraso(2)}>
        <p className="text-sm font-semibold text-tinta/80">
          {visao === 'dia' ? (dataRelativa(data, studio.timezone) === dataBonita(data) ? dataBonita(data) : `${dataRelativa(data, studio.timezone)} · ${dataBonita(data)}`) : `${dataBonita(de)} – ${dataBonita(ate)}`}
        </p>
        {data !== h0 && <button onClick={() => setData(h0)} className="text-sm font-semibold text-rose-500">Ir para hoje</button>}
      </div>

      <div className="surgir mb-4 flex flex-wrap gap-2 text-sm" style={atraso(3)}>
        <button onClick={() => setGaveta('rapido')} className="papel inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-2.5 font-semibold ring-1 ring-linha"><span className="text-st-agendado"><IconeRaio tamanho={17} /></span> Lançamento rápido</button>
        <button onClick={() => setGaveta('bloquear')} className="papel inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-2.5 font-semibold ring-1 ring-linha"><span className="text-st-faltou"><IconeBloqueio tamanho={17} /></span> Bloquear período</button>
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
        className="botao-vinho fixed bottom-[6.5rem] right-5 z-30 grid h-16 w-16 md:right-[max(2rem,calc((100vw-48rem)/2+2rem))] lg:bottom-10 lg:right-[max(2.5rem,calc((100vw-16rem-72rem)/2+2.5rem))] place-items-center rounded-[22px] text-[#fff4ef] transition active:scale-95"><IconeMais tamanho={26} /></button>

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
    <div className="mb-4 flex flex-wrap gap-x-3.5 gap-y-1.5 text-[11px] font-medium text-suave">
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
    <div className="papel surgir relative rounded-[26px] py-3 pl-14 pr-3" style={{ height: altura + 24, ...atraso(4) }}>
      {/* fora do expediente */}
      <div className="absolute inset-y-3 left-14 right-3">
        <div className="hachurado absolute inset-0 rounded-xl opacity-50" />
        {faixas.map((f) => {
          const a = horaParaMinutos(hhmm(f.inicio))
          const b = horaParaMinutos(hhmm(f.fim))
          return <div key={f.id ?? f.inicio} className="absolute inset-x-0 bg-superficie" style={{ top: (a - ini) * PX_MIN, height: (b - a) * PX_MIN }} />
        })}
      </div>
      {horas.map((h) => (
        <div key={h} className="absolute left-0 right-3 flex items-center" style={{ top: 12 + (h - ini) * PX_MIN - 7 }}>
          <span className="w-12 pr-2.5 text-right font-serif text-[13px] text-suave">{String(h / 60).padStart(2, '0')}h</span>
          <span className="h-px flex-1 bg-linha" />
        </div>
      ))}
      {agora.data === data && agora.minutos >= ini && agora.minutos <= fim && (
        <div className="absolute left-12 right-3 z-20 h-0.5 bg-rose-400" style={{ top: 12 + (agora.minutos - ini) * PX_MIN }}>
          <span className="absolute -left-1 -top-[5px] h-3 w-3 rounded-full bg-rose-400 ring-[3px] ring-superficie" />
          <span className="absolute -top-[9px] right-0 rounded-full bg-rose-400 px-1.5 py-px text-[10px] font-bold text-white">agora</span>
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
              className="absolute inset-x-0 z-10 overflow-hidden rounded-2xl border-l-[5px] px-3 py-2 text-left shadow-[0_6px_14px_-10px_rgb(31_18_20/0.5)] transition active:scale-[0.99]"
              style={{ top: (a - ini) * PX_MIN + 1, height: h - 2, borderLeftColor: info.cor, background: `color-mix(in srgb, ${info.cor} 13%, #fffaf5)`, opacity: ag.status === 'faltou' ? 0.6 : 1 }}>
              <span className="flex items-baseline gap-2">
                <span className="font-serif text-[15px] leading-none">{local(ag.inicio, tz).hora}</span>
                <span className="truncate text-sm font-semibold">{nomeCliente(ag)}</span>
              </span>
              {h > 46 && <span className="mt-1 block truncate text-xs text-tinta/60">{nomeServicos(ag)}</span>}
              {h > 70 && <span className="mt-1.5 inline-block rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide" style={{ color: info.cor, background: `color-mix(in srgb, ${info.cor} 16%, transparent)` }}>{info.nome}</span>}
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
          <div key={d} className={`papel rounded-[22px] p-3.5 ${d === h ? 'ring-2 ring-rose-200' : ''}`}>
            <button onClick={() => irPara(d)} className="mb-1 flex w-full items-baseline gap-2 text-left">
              <span className="font-serif text-[1.7rem] leading-none">{Number(dd)}</span>
              <span className="text-sm text-suave">{DIAS_CURTOS[new Date(d + 'T12:00:00Z').getUTCDay()]}</span>
              {bloqueado && <span className="text-xs text-suave">· tem bloqueio</span>}
              <span className="ml-auto text-xs text-suave">{doDia.length ? `${doDia.length} horário${doDia.length > 1 ? 's' : ''}` : 'livre'}</span>
            </button>
            {doDia.map((ag) => (
              <button key={ag.id} onClick={() => abrir(ag)} className="flex w-full items-center gap-2.5 rounded-xl px-1 py-1.5 text-left text-sm active:bg-nude-100">
                <PontoStatus cor={STATUS_INFO[ag.status].cor} />
                <span className="w-11 font-serif text-[15px] text-suave">{local(ag.inicio, tz).hora}</span>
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
