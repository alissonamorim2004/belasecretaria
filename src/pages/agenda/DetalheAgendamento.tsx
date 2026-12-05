import { useState } from 'react'
import { Aviso, Botao, Campo, Entrada, PontoStatus } from '../../components/ui'
import { rpc, supabase, type RpcResult } from '../../lib/supabase'
import { dataRelativa, local } from '../../lib/tempo'
import { STATUS_INFO, type Agendamento, type Studio } from '../../lib/tipos'
import { linkWhatsapp, nomeCliente, nomeServicos, reais, telefoneBonito } from '../../lib/util'
import EscolherHorario from './EscolherHorario'

export default function DetalheAgendamento({ studio, ag, aoMudar }: {
  studio: Studio; ag: Agendamento; aoMudar: () => void
}) {
  const [modo, setModo] = useState<'ver' | 'remarcar' | 'cancelar'>('ver')
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [novaData, setNovaData] = useState(local(ag.inicio, studio.timezone).data)
  const [novoInicio, setNovoInicio] = useState<string | null>(null)
  const [motivo, setMotivo] = useState('')

  const ini = local(ag.inicio, studio.timezone)
  const fim = local(ag.fim, studio.timezone)
  const passou = Date.parse(ag.inicio) <= Date.now()
  const ativo = ['agendado', 'confirmado', 'pendente_sinal'].includes(ag.status)
  const info = STATUS_INFO[ag.status]
  const tel = ag.clientes?.telefone ?? ''

  async function acao(nome: string, fn: string, args: Record<string, unknown>) {
    setOcupado(nome)
    setErro(null)
    try {
      const r = await rpc<RpcResult>(fn, args)
      if (r && r.ok === false) throw new Error(r.erro === 'horario_ocupado' ? 'Esse horário bate com outro agendamento.' : r.erro)
      aoMudar()
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setOcupado(null)
    }
  }

  async function verComprovante() {
    if (!ag.sinal_comprovante_path) return
    const { data, error } = await supabase.storage.from('bela-comprovantes').createSignedUrl(ag.sinal_comprovante_path, 300)
    if (error) return setErro(error.message)
    window.open(data.signedUrl, '_blank')
  }

  if (modo === 'remarcar') {
    return (
      <div className="space-y-4">
        <EscolherHorario studio={studio} servicos={ag.agendamento_itens.map((i) => i.servico_id)}
          data={novaData} onData={setNovaData} valor={novoInicio} onChange={setNovoInicio} />
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        <Botao className="w-full" disabled={!novoInicio} carregando={ocupado === 'remarcar'}
          onClick={() => acao('remarcar', 'bela_remarcar', { p_agendamento: ag.id, p_novo_inicio: novoInicio, p_origem: 'manual' })}>
          Remarcar
        </Botao>
        <Botao variante="fantasma" className="w-full" onClick={() => setModo('ver')}>Voltar</Botao>
      </div>
    )
  }

  if (modo === 'cancelar') {
    return (
      <div className="space-y-4">
        <Campo rotulo="Motivo (opcional)">
          <Entrada value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: cliente pediu" />
        </Campo>
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        <Botao variante="perigo" className="w-full" carregando={ocupado === 'cancelar'}
          onClick={() => acao('cancelar', 'bela_cancelar', { p_agendamento: ag.id, p_motivo: motivo || 'cancelado pela profissional' })}>
          Cancelar agendamento
        </Botao>
        <Botao variante="fantasma" className="w-full" onClick={() => setModo('ver')}>Voltar</Botao>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <div>
        <p className="font-serif text-2xl font-semibold">{nomeCliente(ag)}</p>
        <p className="text-suave">{nomeServicos(ag)}</p>
      </div>

      <div className="grid grid-cols-2 gap-3 text-sm">
        <div className="rounded-2xl bg-superficie p-3">
          <p className="text-suave">Quando</p>
          <p className="font-medium">{dataRelativa(ini.data, studio.timezone)}, {ini.hora}–{fim.hora}</p>
        </div>
        <div className="rounded-2xl bg-superficie p-3">
          <p className="text-suave">Valor</p>
          <p className="font-medium">{reais(ag.valor_total)}</p>
        </div>
        <div className="col-span-2 flex items-center gap-2 rounded-2xl bg-superficie p-3">
          <PontoStatus cor={info.cor} />
          <span className="font-medium">{info.nome}</span>
          <span className="ml-auto text-suave">
            {ag.origem === 'bela' ? 'marcado pela Bela' : ag.origem === 'central' ? 'marcado pelo WhatsApp' : 'marcado por você'}
          </span>
        </div>
      </div>

      {ag.observacao && <Aviso>{ag.observacao}</Aviso>}

      {ag.sinal_status !== 'nao_exige' && (
        <div className="space-y-2 rounded-2xl bg-superficie p-3 text-sm">
          <p>
            Sinal de {reais(ag.sinal_valor)}:{' '}
            <b>{{ pendente: 'aguardando pagamento', pago: 'pago', expirado: 'expirou', nao_exige: '' }[ag.sinal_status]}</b>
            {ag.sinal_status === 'pendente' && ag.sinal_expira_em && ` (até ${local(ag.sinal_expira_em, studio.timezone).hora})`}
          </p>
          <div className="flex flex-wrap gap-3">
            {ag.sinal_comprovante_path && <button className="text-rose-600" onClick={verComprovante}>Ver comprovante</button>}
            {ag.sinal_status === 'pendente' && (
              <button className="text-rose-600" disabled={ocupado !== null}
                onClick={() => acao('sinal', 'bela_sinal_pago', { p_agendamento: ag.id, p_comprovante_path: null, p_valor_lido: ag.sinal_valor })}>
                Marcar sinal como pago
              </button>
            )}
          </div>
        </div>
      )}

      {erro && <Aviso tipo="erro">{erro}</Aviso>}

      <div className="grid gap-2">
        {passou && ['agendado', 'confirmado'].includes(ag.status) && (
          <div className="grid grid-cols-2 gap-2">
            <Botao carregando={ocupado === 'veio'}
              onClick={() => acao('veio', 'bela_finalizar', { p_agendamento: ag.id, p_resultado: 'concluido' })}>Veio</Botao>
            <Botao variante="perigo" carregando={ocupado === 'faltou'}
              onClick={() => acao('faltou', 'bela_finalizar', { p_agendamento: ag.id, p_resultado: 'faltou' })}>Faltou</Botao>
          </div>
        )}
        {!passou && ag.status === 'agendado' && (
          <Botao carregando={ocupado === 'confirmar'}
            onClick={() => acao('confirmar', 'bela_confirmar', { p_agendamento: ag.id })}>Confirmar presença</Botao>
        )}
        {ativo && (
          <div className="grid grid-cols-2 gap-2">
            <Botao variante="secundario" onClick={() => setModo('remarcar')}>Remarcar</Botao>
            <Botao variante="perigo" onClick={() => setModo('cancelar')}>Cancelar</Botao>
          </div>
        )}
        {tel && (
          <a href={linkWhatsapp(tel)} target="_blank" rel="noreferrer"
            className="inline-flex h-12 items-center justify-center gap-2 rounded-2xl border border-linha bg-superficie font-medium">
            WhatsApp · {telefoneBonito(tel)}
          </a>
        )}
      </div>
    </div>
  )
}
