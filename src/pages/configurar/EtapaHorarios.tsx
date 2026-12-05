import { useEffect, useState } from 'react'
import { Aviso, Botao, Campo, Entrada, Interruptor, Selecao, TelaCarregando } from '../../components/ui'
import { supabase } from '../../lib/supabase'
import { DIAS, hhmm, horaParaMinutos } from '../../lib/tempo'
import type { Faixa } from '../../lib/tipos'
import { useStudioPronto } from '../../state/studio'
import type { EtapaProps } from './etapas'

type Semana = { ligado: boolean; faixas: { inicio: string; fim: string }[] }[]

const PADRAO: Semana = DIAS.map((_, d) => ({
  ligado: d >= 1 && d <= 6,
  faixas: d === 6 ? [{ inicio: '08:00', fim: '12:00' }] : [{ inicio: '08:00', fim: '12:00' }, { inicio: '13:00', fim: '18:00' }],
}))

// Segunda primeiro, domingo por último
const ORDEM = [1, 2, 3, 4, 5, 6, 0]

export default function EtapaHorarios({ aoConcluir, rotuloBotao }: EtapaProps) {
  const { studio, atualizar } = useStudioPronto()
  const [semana, setSemana] = useState<Semana | null>(null)
  const [intervalo, setIntervalo] = useState(String(studio.intervalo_entre_min))
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  useEffect(() => {
    supabase.from('horarios_semana').select('*').eq('studio_id', studio.id).order('inicio')
      .then(({ data, error }) => {
        if (error) return setErro(error.message)
        const fx = data as Faixa[]
        if (!fx.length) return setSemana(PADRAO)
        setSemana(DIAS.map((_, d) => {
          const doDia = fx.filter((f) => f.dia_semana === d).map((f) => ({ inicio: hhmm(f.inicio), fim: hhmm(f.fim) }))
          return { ligado: doDia.length > 0, faixas: doDia.length ? doDia : [{ inicio: '08:00', fim: '18:00' }] }
        }))
      })
  }, [studio.id])

  if (!semana) return erro ? <Aviso tipo="erro">{erro}</Aviso> : <TelaCarregando />

  const mudaDia = (d: number, v: Partial<Semana[number]>) =>
    setSemana((s) => s!.map((x, i) => (i === d ? { ...x, ...v } : x)))
  const mudaFaixa = (d: number, i: number, campo: 'inicio' | 'fim', valor: string) =>
    mudaDia(d, { faixas: semana[d].faixas.map((f, j) => (j === i ? { ...f, [campo]: valor } : f)) })

  function copiarParaTodos(d: number) {
    setSemana((s) => s!.map((x) => (x.ligado ? { ...x, faixas: s![d].faixas.map((f) => ({ ...f })) } : x)))
  }

  async function salvar() {
    setErro(null)
    const linhas: Omit<Faixa, 'id'>[] = []
    for (const d of ORDEM) {
      const dia = semana![d]
      if (!dia.ligado) continue
      const ord = [...dia.faixas].sort((a, b) => a.inicio.localeCompare(b.inicio))
      for (const [i, f] of ord.entries()) {
        if (!f.inicio || !f.fim || horaParaMinutos(f.fim) <= horaParaMinutos(f.inicio))
          return setErro(`${DIAS[d]}: o fim precisa ser depois do início.`)
        if (i > 0 && horaParaMinutos(f.inicio) < horaParaMinutos(ord[i - 1].fim))
          return setErro(`${DIAS[d]}: as faixas estão se sobrepondo.`)
        linhas.push({ dia_semana: d, inicio: f.inicio, fim: f.fim })
      }
    }
    if (!linhas.length) return setErro('Ligue pelo menos um dia.')
    setSalvando(true)
    try {
      const del = await supabase.from('horarios_semana').delete().eq('studio_id', studio.id)
      if (del.error) throw del.error
      const ins = await supabase.from('horarios_semana').insert(linhas.map((l) => ({ ...l, studio_id: studio.id })))
      if (ins.error) throw ins.error
      if (Number(intervalo) !== studio.intervalo_entre_min) await atualizar({ intervalo_entre_min: Number(intervalo) })
      aoConcluir()
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setSalvando(false)
    }
  }

  return (
    <div className="space-y-4">
      {ORDEM.map((d) => {
        const dia = semana[d]
        return (
          <div key={d} className="rounded-3xl border border-linha bg-superficie px-4 py-2">
            <Interruptor ligado={dia.ligado} onChange={(v) => mudaDia(d, { ligado: v })} rotulo={DIAS[d]}
              descricao={dia.ligado ? dia.faixas.map((f) => `${f.inicio}–${f.fim}`).join(' e ') : 'Fechado'} />
            {dia.ligado && (
              <div className="space-y-2 pb-3 pt-1">
                {dia.faixas.map((f, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <Entrada type="time" step={900} value={f.inicio} onChange={(e) => mudaFaixa(d, i, 'inicio', e.target.value)} />
                    <span className="text-suave">até</span>
                    <Entrada type="time" step={900} value={f.fim} onChange={(e) => mudaFaixa(d, i, 'fim', e.target.value)} />
                    {dia.faixas.length > 1 && (
                      <button type="button" aria-label="Remover faixa" className="grid h-12 w-10 shrink-0 place-items-center text-suave"
                        onClick={() => mudaDia(d, { faixas: dia.faixas.filter((_, j) => j !== i) })}>✕</button>
                    )}
                  </div>
                ))}
                <div className="flex gap-4 text-sm">
                  <button type="button" className="text-rose-600"
                    onClick={() => mudaDia(d, { faixas: [...dia.faixas, { inicio: dia.faixas.at(-1)?.fim ?? '13:00', fim: '18:00' }] })}>
                    + Faixa (ex.: depois do almoço)
                  </button>
                  <button type="button" className="text-suave" onClick={() => copiarParaTodos(d)}>Copiar para os outros dias</button>
                </div>
              </div>
            )}
          </div>
        )
      })}
      <Campo rotulo="Intervalo entre clientes" dica="Tempo para limpar e preparar antes da próxima.">
        <Selecao value={intervalo} onChange={(e) => setIntervalo(e.target.value)}>
          {[0, 5, 10, 15, 20, 30, 45, 60].map((m) => <option key={m} value={m}>{m ? `${m} minutos` : 'Sem intervalo'}</option>)}
        </Selecao>
      </Campo>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      <Botao onClick={salvar} carregando={salvando} className="w-full">{rotuloBotao}</Botao>
    </div>
  )
}
