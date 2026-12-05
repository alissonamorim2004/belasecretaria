import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Aviso, Botao, Cadeado, Cartao, Gaveta, PontoStatus } from '../components/ui'
import { rpc, supabase } from '../lib/supabase'
import { dataCurta, dataRelativa, local } from '../lib/tempo'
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
  retornos_convertidos?: number
  fora_expediente?: number
}

export default function Inicio() {
  const { studio, atualizar } = useStudioPronto()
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
    const [p, pend, s, n] = await Promise.all([
      supabase.from('agendamentos').select(SELECT_AGENDAMENTO).eq('studio_id', studio.id)
        .in('status', ['agendado', 'confirmado', 'pendente_sinal']).gte('inicio', agora).order('inicio').limit(3),
      pendentesDeMarcacao(studio.id),
      supabase.from('agendamentos').select(SELECT_AGENDAMENTO).eq('studio_id', studio.id)
        .eq('status', 'pendente_sinal').order('inicio'),
      rpc<Numeros>('bela_numeros_mes', { p_studio: studio.id }).catch(() => null),
    ])
    setProximos((p.data as unknown as Agendamento[]) ?? [])
    setPendentes(pend)
    setSinais((s.data as unknown as Agendamento[]) ?? [])
    setNumeros(n)
  }, [studio.id])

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

  return (
    <div className="space-y-6">
      <div>
        <p className="text-suave">Olá, {primeiroNome(studio.nome_profissional) || 'tudo bem'}!</p>
        <h1 className="font-serif text-[2rem] font-semibold leading-tight">{studio.nome_studio || 'Seu studio'}</h1>
      </div>

      {studio.status === 'configurando' && (
        <Aviso>A Bela ainda não foi ativada. <Link to="/configuracoes/testar" className="font-medium text-rose-600">Ativar agora</Link></Aviso>
      )}
      {studio.status === 'teste' && studio.trial_ate && <Aviso>Período de teste até {dataCurta(studio.trial_ate)}.</Aviso>}
      {['pausado', 'cancelado'].includes(studio.status) && (
        <Aviso tipo="erro">Sua assinatura está {studio.status}. Fale com a equipe da Bela.</Aviso>
      )}
      {ativa && studio.evolution_status !== 'conectado' && (
        <Aviso tipo="erro">O WhatsApp não está conectado. <Link to="/configuracoes/whatsapp" className="font-medium underline">Conectar</Link></Aviso>
      )}

      <div className={`rounded-[28px] p-5 ${atendendo ? 'bg-rose-500 text-white' : 'bg-nude-100'}`}>
        <p className="flex items-center gap-2 text-sm">
          <span className={`h-2.5 w-2.5 rounded-full ${atendendo ? 'animate-pulse bg-white' : 'bg-suave'}`} />
          {atendendo ? 'A Bela está atendendo' : studio.bela_pausada ? 'A Bela está pausada' : 'A Bela não está atendendo'}
        </p>
        <Botao onClick={alternarPausa} carregando={pausando}
          variante={atendendo ? 'secundario' : 'primario'} className="mt-4 h-14 w-full text-base">
          {studio.bela_pausada ? '▶ Retomar a Bela' : '⏸ Pausar a Bela'}
        </Botao>
        {erro && <p className="mt-2 text-sm">{erro}</p>}
      </div>

      {numeros?.disponivel ? (
        <Cartao className="bg-gradient-to-br from-rose-50 to-nude-100">
          <p className="text-sm text-suave">Este mês a Bela marcou</p>
          <p className="font-serif text-4xl font-semibold">
            {numeros.marcados_bela} horário{numeros.marcados_bela === 1 ? '' : 's'} <span className="text-rose-600">= {reais(numeros.valor_bela)}</span>
          </p>
          <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs text-suave">
            <div><b className="block text-lg text-tinta">{numeros.confirmacoes}</b>confirmações</div>
            <div><b className="block text-lg text-tinta">{numeros.retornos_convertidos}</b>retornos</div>
            <div><b className="block text-lg text-tinta">{numeros.fora_expediente}</b>fora do horário</div>
          </div>
        </Cartao>
      ) : numeros && <Cadeado>Números do mês: disponível na Bela Completa</Cadeado>}

      {(pendentes.length > 0 || sinais.length > 0) && (
        <section>
          <h2 className="mb-2 font-serif text-xl font-semibold">Pendências</h2>
          <div className="space-y-2">
            {pendentes.map((a) => (
              <Cartao key={a.id} onClick={() => setAberto(a)} className="flex items-center gap-3">
                <span className="text-xl">❓</span>
                <span className="flex-1">
                  <span className="block font-medium">{nomeCliente(a)} veio?</span>
                  <span className="block text-sm text-suave">{dataRelativa(local(a.inicio, tz).data, tz)} às {local(a.inicio, tz).hora} · {nomeServicos(a)}</span>
                </span>
              </Cartao>
            ))}
            {sinais.map((a) => (
              <Cartao key={a.id} onClick={() => setAberto(a)} className="flex items-center gap-3">
                <span className="text-xl">💸</span>
                <span className="flex-1">
                  <span className="block font-medium">Sinal pendente · {nomeCliente(a)}</span>
                  <span className="block text-sm text-suave">{reais(a.sinal_valor)} · {dataRelativa(local(a.inicio, tz).data, tz)} às {local(a.inicio, tz).hora}</span>
                </span>
              </Cartao>
            ))}
          </div>
        </section>
      )}

      <section>
        <div className="mb-2 flex items-baseline justify-between">
          <h2 className="font-serif text-xl font-semibold">Próximos</h2>
          <Link to="/agenda" className="text-sm text-rose-600">Ver agenda</Link>
        </div>
        {proximos.length === 0 ? (
          <p className="rounded-3xl border border-dashed border-linha px-5 py-6 text-center text-suave">Nenhum horário marcado.</p>
        ) : (
          <div className="space-y-2">
            {proximos.map((a) => {
              const l = local(a.inicio, tz)
              return (
                <Cartao key={a.id} onClick={() => setAberto(a)} className="flex items-center gap-4">
                  <div className="w-16 text-center">
                    <p className="font-serif text-2xl font-semibold">{l.hora}</p>
                    <p className="text-xs text-suave">{dataRelativa(l.data, tz)}</p>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{nomeCliente(a)}</p>
                    <p className="truncate text-sm text-suave">{nomeServicos(a)}</p>
                  </div>
                  <PontoStatus cor={STATUS_INFO[a.status].cor} />
                </Cartao>
              )
            })}
          </div>
        )}
      </section>

      <Gaveta aberta={!!aberto} onFechar={() => setAberto(null)} titulo="Agendamento">
        {aberto && <DetalheAgendamento studio={studio} ag={aberto} aoMudar={() => { setAberto(null); void carregar() }} />}
      </Gaveta>
    </div>
  )
}
