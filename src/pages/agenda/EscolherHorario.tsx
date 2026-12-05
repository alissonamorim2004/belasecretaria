import { useEffect, useState } from 'react'
import { Chip, Entrada, Spinner } from '../../components/ui'
import { supabase } from '../../lib/supabase'
import { dataRelativa, hoje, local, paraIso } from '../../lib/tempo'
import type { Studio } from '../../lib/tipos'

/** Data + horários livres de verdade (bela_horarios_livres). "Outro horário" permite forçar. */
export default function EscolherHorario({ studio, servicos, data, onData, valor, onChange }: {
  studio: Studio
  servicos: string[]
  data: string
  onData: (d: string) => void
  valor: string | null
  onChange: (iso: string | null) => void
}) {
  const [livres, setLivres] = useState<string[] | null>(null)
  const [outro, setOutro] = useState(false)
  const [horaManual, setHoraManual] = useState('')

  useEffect(() => {
    if (!servicos.length) { setLivres(null); return }
    let vivo = true
    setLivres(null)
    supabase.rpc('bela_horarios_livres', {
      p_studio: studio.id, p_servicos: servicos, p_de: data, p_ate: data, p_turno: 'qualquer', p_limite: 60,
    }).then(({ data: d }) => vivo && setLivres((d as string[]) ?? []))
    return () => { vivo = false }
  }, [studio.id, servicos.join(','), data]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (outro && horaManual) onChange(paraIso(data, horaManual, studio.timezone))
  }, [outro, horaManual, data]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="space-y-3">
      <Entrada type="date" value={data} min={hoje(studio.timezone)}
        onChange={(e) => { if (e.target.value) { onData(e.target.value); onChange(null) } }} />
      <p className="text-sm text-suave">{dataRelativa(data, studio.timezone)}</p>

      {!servicos.length ? (
        <p className="text-sm text-suave">Escolha o serviço para ver os horários livres.</p>
      ) : livres === null ? (
        <Spinner />
      ) : (
        <>
          {livres.length === 0 && !outro && (
            <p className="text-sm text-suave">Nenhum horário livre nesse dia para esse serviço.</p>
          )}
          {!outro && (
            <div className="flex flex-wrap gap-2">
              {livres.map((iso) => (
                <Chip key={iso} ativo={valor === iso} onClick={() => onChange(iso)}>
                  {local(iso, studio.timezone).hora}
                </Chip>
              ))}
            </div>
          )}
        </>
      )}

      {outro ? (
        <div className="flex items-center gap-3">
          <Entrada type="time" step={300} value={horaManual} onChange={(e) => setHoraManual(e.target.value)} className="max-w-36" />
          <button type="button" className="text-sm text-suave" onClick={() => { setOutro(false); setHoraManual(''); onChange(null) }}>
            Ver horários livres
          </button>
        </div>
      ) : (
        <button type="button" className="text-sm text-rose-600" onClick={() => { setOutro(true); onChange(null) }}>
          Outro horário (fora da lista)
        </button>
      )}
    </div>
  )
}
