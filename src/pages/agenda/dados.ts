import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { paraIso, somaDias } from '../../lib/tempo'
import { SELECT_AGENDAMENTO, type Agendamento, type Bloqueio, type Faixa, type Servico, type Studio } from '../../lib/tipos'

export function useServicos(studioId: string) {
  const [servicos, setServicos] = useState<Servico[]>([])
  useEffect(() => {
    supabase.from('servicos').select('*').eq('studio_id', studioId).eq('ativo', true).order('ordem')
      .then(({ data }) => setServicos((data as Servico[]) ?? []))
  }, [studioId])
  return servicos
}

export function useExpediente(studioId: string) {
  const [faixas, setFaixas] = useState<Faixa[]>([])
  useEffect(() => {
    supabase.from('horarios_semana').select('*').eq('studio_id', studioId).order('inicio')
      .then(({ data }) => setFaixas((data as Faixa[]) ?? []))
  }, [studioId])
  return faixas
}

/** Agendamentos e bloqueios entre duas datas locais (inclusive) */
export function useAgenda(studio: Studio, de: string, ate: string) {
  const [agendamentos, setAgendamentos] = useState<Agendamento[]>([])
  const [bloqueios, setBloqueios] = useState<Bloqueio[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)

  const recarregar = useCallback(async () => {
    const ini = paraIso(de, '00:00', studio.timezone)
    const fim = paraIso(somaDias(ate, 1), '00:00', studio.timezone)
    const [a, b] = await Promise.all([
      supabase.from('agendamentos').select(SELECT_AGENDAMENTO)
        .eq('studio_id', studio.id).neq('status', 'cancelado')
        .gte('inicio', ini).lt('inicio', fim).order('inicio'),
      supabase.from('bloqueios').select('*').eq('studio_id', studio.id)
        .lt('inicio', fim).gt('fim', ini).order('inicio'),
    ])
    if (a.error || b.error) setErro((a.error ?? b.error)!.message)
    else {
      setAgendamentos(a.data as unknown as Agendamento[])
      setBloqueios(b.data as Bloqueio[])
      setErro(null)
    }
    setCarregando(false)
  }, [studio.id, studio.timezone, de, ate])

  useEffect(() => {
    setCarregando(true)
    void recarregar()
  }, [recarregar])

  // Atualiza quando volta para o app
  useEffect(() => {
    const vis = () => document.visibilityState === 'visible' && void recarregar()
    document.addEventListener('visibilitychange', vis)
    return () => document.removeEventListener('visibilitychange', vis)
  }, [recarregar])

  return { agendamentos, bloqueios, carregando, erro, recarregar }
}

/** Agendamentos que já passaram e esperam "Veio" ou "Faltou" */
export async function pendentesDeMarcacao(studioId: string) {
  const { data } = await supabase.from('agendamentos').select(SELECT_AGENDAMENTO)
    .eq('studio_id', studioId).in('status', ['agendado', 'confirmado'])
    .lt('inicio', new Date().toISOString()).order('inicio')
  return (data as unknown as Agendamento[]) ?? []
}
