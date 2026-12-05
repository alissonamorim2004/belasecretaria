import { useCallback, useEffect, useState } from 'react'
import { Cadeado, Spinner, Titulo, Vazio } from '../components/ui'
import { supabase } from '../lib/supabase'
import { dataRelativa, hoje, local } from '../lib/tempo'
import { telefoneBonito } from '../lib/util'
import { useStudioPronto } from '../state/studio'

interface Item {
  id: string
  dia: string
  turno: 'manha' | 'tarde' | 'noite' | 'qualquer'
  status: 'aguardando' | 'oferecido'
  oferta_inicio: string | null
  clientes: { nome: string | null; telefone: string } | null
  servicos: { nome: string } | null
}

const TURNOS = { manha: 'manhã', tarde: 'tarde', noite: 'noite', qualquer: 'qualquer horário' }

export default function ListaEspera() {
  const { studio } = useStudioPronto()
  const [itens, setItens] = useState<Item[] | null>(null)

  const carregar = useCallback(async () => {
    const { data } = await supabase.from('lista_espera')
      .select('id, dia, turno, status, oferta_inicio, clientes(nome, telefone), servicos(nome)')
      .eq('studio_id', studio.id).in('status', ['aguardando', 'oferecido'])
      .gte('dia', hoje(studio.timezone)).order('dia').order('created_at')
    setItens((data as unknown as Item[]) ?? [])
  }, [studio.id, studio.timezone])

  useEffect(() => { if (studio.recursos.lista_espera) void carregar() }, [carregar, studio.recursos.lista_espera])

  if (!studio.recursos.lista_espera) {
    return (
      <div>
        <Titulo sub="Quando uma cliente desmarca, a Bela oferece a vaga para quem está esperando.">Lista de espera</Titulo>
        <Cadeado />
      </div>
    )
  }

  async function remover(id: string) {
    setItens((l) => l?.filter((x) => x.id !== id) ?? null)
    await supabase.from('lista_espera').update({ status: 'cancelado' }).eq('id', id)
  }

  const dias = [...new Set((itens ?? []).map((i) => i.dia))]

  return (
    <div>
      <Titulo sub="Quando uma cliente desmarca, a Bela oferece a vaga para a primeira da fila.">Lista de espera</Titulo>
      {itens === null ? <Spinner /> : itens.length === 0 ? <Vazio>Ninguém esperando vaga.</Vazio> : (
        <div className="space-y-5">
          {dias.map((d) => (
            <section key={d}>
              <h2 className="mb-2 font-medium">{dataRelativa(d, studio.timezone)}</h2>
              <div className="space-y-2">
                {itens.filter((i) => i.dia === d).map((i, n) => (
                  <div key={i.id} className="flex items-center gap-3 rounded-3xl border border-linha bg-superficie p-4">
                    <span className="grid h-8 w-8 place-items-center rounded-full bg-nude-100 text-sm font-medium">{n + 1}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{i.clientes?.nome || telefoneBonito(i.clientes?.telefone)}</p>
                      <p className="text-sm text-suave">{i.servicos?.nome} · {TURNOS[i.turno]}</p>
                      {i.status === 'oferecido' && i.oferta_inicio && (
                        <p className="text-sm text-rose-600">Vaga oferecida: {local(i.oferta_inicio, studio.timezone).hora}, esperando resposta</p>
                      )}
                    </div>
                    <button onClick={() => remover(i.id)} className="text-sm text-suave">Tirar</button>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
