import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { IconeBrilho, IconePausa, IconePergunta, IconePix, IconePlay, IconeSeta } from '../components/icones'
import { atraso, Aviso, Avatar, Botao, Cadeado, Cartao, Gaveta, Secao, cx } from '../components/ui'
import { rpc, supabase } from '../lib/supabase'
import { dataBonita, dataCurta, dataRelativa, hoje, local, paraIso, somaDias } from '../lib/tempo'
import { SELECT_AGENDAMENTO, STATUS_INFO, type Agendamento } from '../lib/tipos'
import { nomeCliente, nomeServicos, primeiroNome, reais } from '../lib/util'
import { useStudioPronto } from '../state/studio'
import { pendentesDeMarcacao } from './agenda/dados'
import DetalheAgendamento from './agenda/DetalheAgendamento'

interface Numeros {
  disponivel: boolean
  marcados_bela?: number
  valor_bela?: number
  confirmacoes?: number
  cancelados?: number
  retornos_convertidos?: number
  fora_expediente?: number
}

const CURTO: Record<string, string> = { agendado: 'a confirmar', confirmado: 'confirmada', pendente_sinal: 'sinal pendente' }
const DIAS_LONGOS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']

export default function Inicio() {
  const { studio, atualizar } = useStudioPronto()
  const [doDia, setDoDia] = useState<Agendamento[]>([])
  const [proximos, setProximos] = useState<Agendamento[]>([])
  const [pendentes, setPendentes] = useState<Agendamento[]>([])
  const [sinais, setSinais] = useState<Agendamento[]>([])
  const [numeros, setNumeros] = useState<Numeros | null>(null)
  const [aberto, setAberto] = useState<Agendamento | null>(null)
  const [pausando, setPausando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const tz = studio.timezone

  const carregar = useCallback(async () => {
    const agora = new Date().toISOString()
    const d = hoje(tz)
    const [dia, p, pend, s, n] = await Promise.all([
      supabase.from('agendamentos').select(SELECT_AGENDAMENTO).eq('studio_id', studio.id)
        .in('status', ['agendado', 'confirmado', 'pendente_sinal', 'concluido'])
        .gte('inicio', paraIso(d, '00:00', tz)).lt('inicio', paraIso(somaDias(d, 1), '00:00', tz)).order('inicio'),
      supabase.from('agendamentos').select(SELECT_AGENDAMENTO).eq('studio_id', studio.id)
        .in('status', ['agendado', 'confirmado', 'pendente_sinal']).gte('inicio', agora).order('inicio').limit(4),
      pendentesDeMarcacao(studio.id),
      supabase.from('agendamentos').select(SELECT_AGENDAMENTO).eq('studio_id', studio.id)
        .eq('status', 'pendente_sinal').order('inicio'),
      rpc<Numeros>('bela_numeros_mes', { p_studio: studio.id }).catch(() => null),
    ])
    setDoDia((dia.data as unknown as Agendamento[]) ?? [])
    setProximos((p.data as unknown as Agendamento[]) ?? [])
    setPendentes(pend)
    setSinais((s.data as unknown as Agendamento[]) ?? [])
    setNumeros(n)
  }, [studio.id, tz])

  useEffect(() => { void carregar() }, [carregar])

  async function alternarPausa() {
    setPausando(true)
    setErro(null)
    try {
      await atualizar({ bela_pausada: !studio.bela_pausada })
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setPausando(false)
    }
  }

  const ativa = ['teste', 'ativo'].includes(studio.status)
  const atendendo = ativa && !studio.bela_pausada && studio.evolution_status === 'conectado'
  const agoraLocal = local(new Date(), tz)
  const hora = agoraLocal.minutos / 60
  const saudacao = hora < 12 ? 'Bom dia' : hora < 18 ? 'Boa tarde' : 'Boa noite'
  const [, mes, dia] = agoraLocal.data.split('-').map(Number)
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
  const recado = recadoDaBela(doDia, sinais, proximos, tz)
  const pend = pendentes.length + sinais.length

  return (
    <div className="space-y-7">
      <header className="surgir flex items-end justify-between gap-4">
        <div>
          <p className="rotulo-sobre text-rose-400">{DIAS_LONGOS[agoraLocal.dow]} · {dia} de {MESES[mes - 1]}</p>
          <h1 className="mt-2 font-serif text-[2.6rem] leading-[1] tracking-[-0.025em]">
            {saudacao},<br className="sm:hidden" />{' '}{primeiroNome(studio.nome_profissional) || 'tudo bem'}
          </h1>
        </div>
        <Link to="/configuracoes" aria-label="Ajustes do studio"><Avatar nome={studio.nome_studio} tamanho={48} /></Link>
      </header>

      {(studio.status === 'configurando' || (studio.status === 'teste' && studio.trial_ate) ||
        ['vencido', 'pausado', 'cancelado'].includes(studio.status) || (ativa && studio.evolution_status !== 'conectado')) && (
        <div className="surgir space-y-2" style={atraso(1)}>
          {studio.status === 'configurando' && (
            <Aviso>Eu ainda não fui ativada. <Link to="/configuracoes/testar" className="font-semibold text-rose-500 underline">Ativar agora</Link></Aviso>
          )}
          {studio.status === 'teste' && studio.trial_ate && (
            <Aviso>Período de teste até <b>{dataCurta(studio.trial_ate)}</b>. <a href="/vendas" className="font-semibold text-rose-500 underline">Assinar</a></Aviso>
          )}
          {studio.status === 'vencido' && (
            <Aviso tipo="erro">Seu período de teste acabou e eu parei de responder suas clientes. <a href="/vendas" className="font-semibold underline">Assinar a Bela</a> (use o mesmo e-mail deste login).</Aviso>
          )}
          {['pausado', 'cancelado'].includes(studio.status) && (
            <Aviso tipo="erro">Sua assinatura está {studio.status}. Fale com a equipe da Bela.</Aviso>
          )}
          {ativa && studio.evolution_status !== 'conectado' && (
            <Aviso tipo="erro">Seu WhatsApp está desconectado, então não consigo responder. <Link to="/configuracoes/whatsapp" className="font-semibold underline">Conectar</Link></Aviso>
          )}
        </div>
      )}

      <div className="space-y-7 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:items-start lg:gap-8 lg:space-y-0">
      <div className="space-y-7">
      {/* recado da Bela */}
      <div className={cx('surgir rounded-[30px] p-5', atendendo ? 'esmalte' : 'papel ring-1 ring-linha')} style={atraso(2)}>
        <div className="flex items-center justify-between">
          <span className={cx('inline-flex items-center gap-2 whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold',
            atendendo ? 'bg-white/12 text-[#fbeee8] ring-1 ring-white/15' : 'bg-nude-100 text-suave')}>
            <span className={cx('h-2 w-2 rounded-full', atendendo ? 'animate-pulsar bg-pessego' : 'bg-suave')} />
            {atendendo ? 'Atendendo agora' : studio.bela_pausada ? 'Pausada' : 'Sem atender'}
          </span>
          <span className={cx('rotulo-sobre flex items-center gap-2', atendendo ? 'text-[#fbeee8]/60' : 'text-suave')}>
            <span className="hidden whitespace-nowrap sm:inline">Recado da Bela</span>
            <img src="/bela/avatar.webp" alt="" width={32} height={32}
              className={cx('h-8 w-8 rounded-full object-cover', atendendo ? 'ring-2 ring-white/25' : 'ring-2 ring-rose-100')} />
          </span>
        </div>

        <p className={cx('mt-5 font-serif text-[1.7rem] leading-[1.12] tracking-[-0.015em] text-pretty', !atendendo && 'text-tinta')}>
          {studio.bela_pausada ? 'Estou pausada. Suas clientes ficam sem resposta até você me retomar.' : recado.principal}
        </p>
        {!studio.bela_pausada && recado.detalhe && (
          <p className={cx('mt-3 text-[15px] leading-snug', atendendo ? 'text-[#fbeee8]/75' : 'text-suave')}>{recado.detalhe}</p>
        )}

        <Botao onClick={alternarPausa} carregando={pausando} variante={atendendo ? 'vidro' : 'primario'} className="mt-5 w-full">
          {studio.bela_pausada ? <><IconePlay tamanho={18} /> Retomar a Bela</> : <><IconePausa tamanho={18} /> Pausar a Bela</>}
        </Botao>
        {erro && <p className="mt-2 text-sm">{erro}</p>}
      </div>

      {/* números do mês */}
      {numeros?.disponivel ? (
        <Cartao className="surgir overflow-hidden p-5" style={atraso(3)}>
          <div className="flex items-center gap-2 text-rose-400">
            <IconeBrilho tamanho={18} />
            <p className="rotulo-sobre">Este mês eu marquei</p>
          </div>
          <div className="mt-3 flex flex-wrap items-end gap-x-3 gap-y-1">
            <p className="font-serif text-[3.4rem] leading-[0.9] tracking-[-0.03em]">
              {numeros.marcados_bela}<span className="text-[1.5rem] tracking-normal"> horário{numeros.marcados_bela === 1 ? '' : 's'}</span>
            </p>
            <span className="mb-1 rounded-full bg-pessego/45 px-3 py-1 text-sm font-bold text-vinho">{reais(numeros.valor_bela)}</span>
          </div>
          <div className="mt-5 grid grid-cols-2 gap-2">
            {[
              [numeros.confirmacoes, 'confirmações'],
              [numeros.cancelados ?? 0, 'cancelamentos'],
              [numeros.retornos_convertidos, 'voltaram pela manutenção'],
              [numeros.fora_expediente, 'respostas fora do horário'],
            ].map(([v, r]) => (
              <div key={r} className="rounded-2xl bg-fundo px-3 py-2.5">
                <b className="block font-serif text-[1.6rem] font-normal leading-none">{v}</b>
                <span className="mt-1 block text-[11px] leading-tight text-suave">{r}</span>
              </div>
            ))}
          </div>
        </Cartao>
      ) : numeros && <div className="surgir" style={atraso(3)}><Cadeado>Números do mês: disponível na Bela Completa</Cadeado></div>}
      </div>

      <div className="space-y-7">

      {pend > 0 && (
        <Secao titulo={<>Pendências <span className="ml-1 align-middle rounded-full bg-st-agendado/20 px-2 py-0.5 font-sans text-xs font-bold text-[#9a6413]">{pend}</span></>} style={atraso(4)}>
          <div className="space-y-2.5">
            {pendentes.map((a) => (
              <Cartao key={a.id} onClick={() => setAberto(a)} className="flex items-center gap-3.5">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-st-agendado/18 text-[#9a6413]"><IconePergunta /></span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">A {primeiroNome(nomeCliente(a))} veio?</span>
                  <span className="block truncate text-sm text-suave">{dataRelativa(local(a.inicio, tz).data, tz)} às {local(a.inicio, tz).hora} · {nomeServicos(a)}</span>
                </span>
                <span className="text-suave"><IconeSeta /></span>
              </Cartao>
            ))}
            {sinais.map((a) => (
              <Cartao key={a.id} onClick={() => setAberto(a)} className="flex items-center gap-3.5">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-st-sinal/15 text-st-sinal"><IconePix /></span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">Esperando o sinal da {primeiroNome(nomeCliente(a))}</span>
                  <span className="block truncate text-sm text-suave">{reais(a.sinal_valor)} · {dataRelativa(local(a.inicio, tz).data, tz)} às {local(a.inicio, tz).hora}</span>
                </span>
                <span className="text-suave"><IconeSeta /></span>
              </Cartao>
            ))}
          </div>
        </Secao>
      )}

      <Secao titulo="Próximas clientes" style={atraso(5)}
        acao={<Link to="/agenda" className="inline-flex items-center gap-0.5 text-sm font-semibold text-rose-500">Agenda <IconeSeta tamanho={16} /></Link>}>
        {proximos.length === 0 ? (
          <p className="rounded-[22px] border border-dashed border-nude-300 px-5 py-7 text-center text-suave">Nenhum horário marcado. Se alguém chamar, eu marco.</p>
        ) : (
          <ol className="papel overflow-hidden rounded-[24px]">
            {proximos.map((a, i) => {
              const l = local(a.inicio, tz)
              const info = STATUS_INFO[a.status]
              return (
                <li key={a.id} className={cx(i > 0 && 'border-t border-linha')}>
                  <button onClick={() => setAberto(a)} className="flex w-full items-center gap-4 px-4 py-3.5 text-left active:bg-nude-100">
                    <span className="w-[3.6rem] shrink-0">
                      <span className="block font-serif text-[1.55rem] leading-none tracking-[-0.02em]">{l.hora}</span>
                      <span className="mt-1 block text-[11px] font-semibold uppercase tracking-wider text-suave">
                        {l.data === hoje(tz) ? 'hoje' : dataRelativa(l.data, tz) === 'Amanhã' ? 'amanhã' : dataBonita(l.data).split(',')[0]}
                      </span>
                    </span>
                    <span className="h-9 w-[3px] shrink-0 rounded-full" style={{ background: info.cor }} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{nomeCliente(a)}</span>
                      <span className="block truncate text-sm text-suave">{nomeServicos(a)} · <span style={{ color: info.cor }} className="font-semibold">{CURTO[a.status] ?? info.nome.toLowerCase()}</span></span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ol>
        )}
      </Secao>
      </div>
      </div>

      <Gaveta aberta={!!aberto} onFechar={() => setAberto(null)} titulo="Agendamento">
        {aberto && <DetalheAgendamento studio={studio} ag={aberto} aoMudar={() => { setAberto(null); void carregar() }} />}
      </Gaveta>
    </div>
  )
}

/** O que a Bela "conta" sobre o dia, em primeira pessoa */
function recadoDaBela(doDia: Agendamento[], sinais: Agendamento[], proximos: Agendamento[], tz: string) {
  const ativos = doDia.filter((a) => a.status !== 'cancelado')
  if (ativos.length === 0) {
    const prox = proximos[0]
    return {
      principal: 'Hoje sua agenda está livre. Se alguém chamar, eu marco.',
      detalhe: prox ? `A próxima é a ${primeiroNome(nomeCliente(prox))}, ${dataRelativa(local(prox.inicio, tz).data, tz).toLowerCase()} às ${local(prox.inicio, tz).hora}.` : null,
    }
  }
  const n = ativos.length
  const confirmadas = ativos.filter((a) => a.status === 'confirmado' || a.status === 'concluido').length
  const principal = `Hoje você tem ${n} cliente${n > 1 ? 's' : ''}. ` +
    (confirmadas === n ? 'Todas confirmadas.' : confirmadas > 0 ? `Já confirmei ${confirmadas}.` : 'Estou confirmando.')
  const partes: string[] = []
  const prox = proximos.find((a) => local(a.inicio, tz).data === hoje(tz))
  if (prox) partes.push(`A próxima é a ${primeiroNome(nomeCliente(prox))}, às ${local(prox.inicio, tz).hora}.`)
  const sinalHoje = sinais.find((s) => local(s.inicio, tz).data === hoje(tz))
  if (sinalHoje) {
    partes.push(sinalHoje.id === prox?.id
      ? 'Ainda estou esperando o sinal dela.'
      : `Estou esperando o sinal da ${primeiroNome(nomeCliente(sinalHoje))}.`)
  }
  const detalhe = partes.length ? partes.join(' ') : null
  return { principal, detalhe }
}
