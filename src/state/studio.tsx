import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { rpc, supabase } from '../lib/supabase'
import type { Studio } from '../lib/tipos'

interface Ctx {
  session: Session | null
  carregando: boolean
  studio: Studio | null
  erro: string | null
  recarregar: () => Promise<Studio | null>
  atualizar: (campos: Partial<Studio>) => Promise<void>
  sair: () => Promise<void>
}

const StudioCtx = createContext<Ctx | null>(null)

export function StudioProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [studio, setStudio] = useState<Studio | null>(null)
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)

  const recarregar = useCallback(async () => {
    try {
      const s = await rpc<Studio>('bela_meu_studio')
      setStudio(s)
      setErro(null)
      return s
    } catch (e) {
      setErro((e as Error).message)
      return null
    }
  }, [])

  // Quem está logado agora. O Supabase manda SIGNED_IN de novo toda vez que a aba volta a ficar
  // visível; só é login de verdade quando muda o usuário. Sem isso a tela de carregando desmontava
  // o assistente e a profissional perdia o que tinha preenchido.
  const usuarioAtual = useRef<string | null>(null)

  useEffect(() => {
    let vivo = true
    supabase.auth.getSession().then(async ({ data }) => {
      if (!vivo) return
      usuarioAtual.current = data.session?.user.id ?? null
      setSession(data.session)
      if (data.session) await recarregar()
      setCarregando(false)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((evento, s) => {
      const id = s?.user.id ?? null
      // Mesmo usuário: só troca a sessão se o token mudou (evita re-render à toa)
      setSession((antes) => (antes?.access_token === s?.access_token ? antes : s))
      if (evento === 'SIGNED_IN' && id !== usuarioAtual.current) {
        usuarioAtual.current = id
        setCarregando(true)
        recarregar().finally(() => setCarregando(false))
      }
      if (evento === 'SIGNED_OUT') {
        usuarioAtual.current = null
        setStudio(null)
      }
    })
    return () => {
      vivo = false
      sub.subscription.unsubscribe()
    }
  }, [recarregar])

  const atualizar = useCallback(async (campos: Partial<Studio>) => {
    if (!studio) return
    const { recursos: _r, is_admin: _a, ...resto } = campos as Studio
    void _r; void _a
    const { error } = await supabase.from('studios').update(resto).eq('id', studio.id)
    if (error) throw new Error(error.message)
    setStudio((s) => (s ? { ...s, ...campos } : s))
  }, [studio])

  const sair = useCallback(async () => {
    await supabase.auth.signOut()
    setStudio(null)
  }, [])

  return (
    <StudioCtx.Provider value={{ session, carregando, studio, erro, recarregar, atualizar, sair }}>
      {children}
    </StudioCtx.Provider>
  )
}

export function useStudio() {
  const c = useContext(StudioCtx)
  if (!c) throw new Error('useStudio fora do StudioProvider')
  return c
}

/** Para páginas que só aparecem com studio carregado */
export function useStudioPronto() {
  const c = useStudio()
  if (!c.studio) throw new Error('studio não carregado')
  return { ...c, studio: c.studio }
}
