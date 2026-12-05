import { useState } from 'react'
import { Aviso, Botao, Campo, Entrada, Interruptor } from '../../components/ui'
import { supabase } from '../../lib/supabase'
import { paraIso, somaDias } from '../../lib/tempo'
import type { Studio } from '../../lib/tipos'

export default function Bloquear({ studio, dataInicial, aoSalvar }: {
  studio: Studio; dataInicial: string; aoSalvar: () => void
}) {
  const [diaInteiro, setDiaInteiro] = useState(false)
  const [de, setDe] = useState(dataInicial)
  const [ate, setAte] = useState(dataInicial)
  const [hIni, setHIni] = useState('12:00')
  const [hFim, setHFim] = useState('14:00')
  const [motivo, setMotivo] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  async function salvar() {
    const inicio = paraIso(de, diaInteiro ? '00:00' : hIni, studio.timezone)
    const fim = diaInteiro ? paraIso(somaDias(ate, 1), '00:00', studio.timezone) : paraIso(ate, hFim, studio.timezone)
    if (Date.parse(fim) <= Date.parse(inicio)) return setErro('O fim precisa ser depois do início.')
    setSalvando(true)
    setErro(null)
    const { error } = await supabase.from('bloqueios').insert({
      studio_id: studio.id, inicio, fim, motivo: motivo.trim() || null,
    })
    setSalvando(false)
    if (error) return setErro(error.message)
    aoSalvar()
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-suave">A Bela não oferece horários dentro do período bloqueado.</p>
      <Interruptor ligado={diaInteiro} onChange={setDiaInteiro} rotulo="Dia inteiro" />
      <div className="grid grid-cols-2 gap-3">
        <Campo rotulo="De">
          <Entrada type="date" value={de} onChange={(e) => { setDe(e.target.value); if (e.target.value > ate) setAte(e.target.value) }} />
        </Campo>
        {!diaInteiro && <Campo rotulo="às"><Entrada type="time" value={hIni} onChange={(e) => setHIni(e.target.value)} /></Campo>}
        <Campo rotulo="Até">
          <Entrada type="date" value={ate} min={de} onChange={(e) => setAte(e.target.value)} />
        </Campo>
        {!diaInteiro && <Campo rotulo="às"><Entrada type="time" value={hFim} onChange={(e) => setHFim(e.target.value)} /></Campo>}
      </div>
      <Campo rotulo="Motivo (só você vê)">
        <Entrada value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: médico, curso, folga" />
      </Campo>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      <Botao onClick={salvar} carregando={salvando} className="w-full">Bloquear</Botao>
    </div>
  )
}
