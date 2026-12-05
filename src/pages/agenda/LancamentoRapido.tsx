import { useRef, useState, type FormEvent } from 'react'
import { Aviso, Botao, Campo, Entrada, Selecao } from '../../components/ui'
import { rpc, type RpcResult } from '../../lib/supabase'
import { dataBonita, paraIso } from '../../lib/tempo'
import type { Servico, Studio } from '../../lib/tipos'
import { telefoneE164 } from '../../lib/util'

interface Lancado { quando: string; nome: string; ok: boolean; erro?: string }

/** Passar o caderno para a agenda: vários seguidos, mantendo data e serviço entre um e outro. */
export default function LancamentoRapido({ studio, servicos, dataInicial, aoMudar }: {
  studio: Studio; servicos: Servico[]; dataInicial: string; aoMudar: () => void
}) {
  const [data, setData] = useState(dataInicial)
  const [hora, setHora] = useState('')
  const [nome, setNome] = useState('')
  const [tel, setTel] = useState('')
  const [servico, setServico] = useState(servicos[0]?.id ?? '')
  const [lancados, setLancados] = useState<Lancado[]>([])
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const horaRef = useRef<HTMLInputElement>(null)

  async function salvar(e: FormEvent) {
    e.preventDefault()
    const e164 = telefoneE164(tel)
    if (!hora) return setErro('Informe a hora.')
    if (!e164) return setErro('WhatsApp com DDD, ex.: 69 99999-0000.')
    if (!servico) return setErro('Escolha o serviço.')
    setErro(null)
    setSalvando(true)
    const quando = `${dataBonita(data)} ${hora}`
    try {
      const r = await rpc<RpcResult>('bela_agendar', {
        p_studio: studio.id, p_telefone: e164, p_nome: nome.trim() || null,
        p_servicos: [servico], p_inicio: paraIso(data, hora, studio.timezone), p_origem: 'manual',
      })
      if (!r.ok) {
        setLancados((l) => [{ quando, nome, ok: false, erro: r.erro === 'horario_ocupado' ? 'bate com outro horário' : r.erro }, ...l])
      } else {
        setLancados((l) => [{ quando, nome: nome || e164, ok: true }, ...l])
        setHora(''); setNome(''); setTel('')
        aoMudar()
        horaRef.current?.focus()
      }
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setSalvando(false)
    }
  }

  return (
    <form onSubmit={salvar} className="space-y-3">
      <p className="text-sm text-suave">Para passar os horários do caderno. A data e o serviço ficam para o próximo.</p>
      <div className="grid grid-cols-[1fr_7rem] gap-3">
        <Campo rotulo="Dia"><Entrada type="date" value={data} onChange={(e) => setData(e.target.value)} /></Campo>
        <Campo rotulo="Hora"><Entrada ref={horaRef} type="time" value={hora} onChange={(e) => setHora(e.target.value)} /></Campo>
      </div>
      <Campo rotulo="Serviço">
        <Selecao value={servico} onChange={(e) => setServico(e.target.value)}>
          {servicos.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
        </Selecao>
      </Campo>
      <div className="grid grid-cols-2 gap-3">
        <Campo rotulo="Nome"><Entrada value={nome} onChange={(e) => setNome(e.target.value)} /></Campo>
        <Campo rotulo="WhatsApp"><Entrada inputMode="tel" value={tel} onChange={(e) => setTel(e.target.value)} /></Campo>
      </div>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      <Botao type="submit" carregando={salvando} className="w-full">Salvar e lançar o próximo</Botao>
      {lancados.length > 0 && (
        <ul className="space-y-1.5 pt-2 text-sm">
          {lancados.map((l, i) => (
            <li key={i} className={`flex justify-between rounded-xl px-3 py-2 ${l.ok ? 'bg-[#edf5ef]' : 'bg-[#fbeeec]'}`}>
              <span>{l.ok ? '✓' : '✕'} {l.nome}</span>
              <span className="text-suave">{l.quando}{l.erro ? ` · ${l.erro}` : ''}</span>
            </li>
          ))}
        </ul>
      )}
    </form>
  )
}
