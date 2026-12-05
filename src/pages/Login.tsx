import { useState, type FormEvent } from 'react'
import { atraso, Aviso, Botao, Campo, Entrada, MarcaBela } from '../components/ui'
import { supabase } from '../lib/supabase'

const ERROS_CADASTRO: Record<string, string> = {
  user_already_exists: 'Esse e-mail já tem conta. Use "Já tenho conta. Entrar".',
  email_address_invalid: 'E-mail inválido.',
  weak_password: 'Senha fraca. Use pelo menos 8 caracteres, com letras e números.',
  over_email_send_rate_limit: 'Muitas tentativas. Espere um pouco e tente de novo.',
  signup_disabled: 'O cadastro está desligado no Supabase (Authentication → Sign In / Providers).',
}

export default function Login() {
  const [modo, setModo] = useState<'entrar' | 'criar'>('entrar')
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [carregando, setCarregando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)

  async function google() {
    setErro(null)
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    })
    if (error) setErro(error.message)
  }

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setErro(null)
    setAviso(null)
    setCarregando(true)
    try {
      if (modo === 'entrar') {
        const { error } = await supabase.auth.signInWithPassword({ email, password: senha })
        if (error) throw new Error(error.message === 'Invalid login credentials' ? 'E-mail ou senha incorretos.' : error.message)
      } else {
        const { data, error } = await supabase.auth.signUp({
          email, password: senha, options: { emailRedirectTo: window.location.origin },
        })
        if (error) throw new Error(ERROS_CADASTRO[error.code ?? ''] ?? error.message)
        if (!data.session) setAviso('Enviamos um link para o seu e-mail. Abra para confirmar a conta.')
      }
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setCarregando(false)
    }
  }

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[1.1fr_1fr]">
      {/* capa: a Bela (ilustração) à direita, texto sobre o vinho à esquerda */}
      <div className="esmalte safe-top relative min-h-[31rem] overflow-hidden px-6 pb-24 [--topo:3rem] lg:min-h-dvh lg:px-14 lg:pb-12 lg:[--topo:4.5rem]">
        <img src="/bela/capa.webp" alt="" aria-hidden width={1000} height={1250}
          className="pointer-events-none absolute inset-0 h-full w-full object-cover object-[72%_12%] lg:object-[80%_top]" />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#560a1f] from-20% via-[#560a1f]/55 via-50% to-transparent to-75% lg:from-25% lg:via-[#560a1f]/35" />
        <div className="relative mx-auto w-full max-w-md lg:mx-0">
          <div className="surgir flex items-center gap-3">
            <MarcaBela tamanho={40} clara />
            <span className="rotulo-sobre max-w-[11rem] text-[#fbeee8]/75 sm:max-w-none">Secretária dos studios de Vilhena</span>
          </div>
          <h1 className="surgir mt-8 font-serif text-[5.5rem] leading-[0.85] tracking-[-0.04em] drop-shadow-[0_2px_12px_rgb(60_5_20/0.45)] lg:mt-14 lg:text-[7.5rem]" style={atraso(1)}>Bela</h1>
          <p className="surgir mt-4 max-w-[12.5rem] text-lg leading-snug text-[#fbeee8]/90 drop-shadow-[0_1px_8px_rgb(60_5_20/0.6)] sm:max-w-[17rem]" style={atraso(2)}>
            Você atendendo. Eu respondendo suas clientes no WhatsApp.
          </p>
        </div>
      </div>

      {/* formulário */}
      <div className="relative -mt-12 rounded-t-[36px] bg-fundo px-6 pb-10 pt-8 lg:mt-0 lg:flex lg:items-center lg:rounded-none lg:px-12 lg:py-12">
        <div className="mx-auto w-full max-w-md">
          <h2 className="surgir font-serif text-[1.9rem] leading-tight" style={atraso(4)}>
            {modo === 'entrar' ? 'Entrar no seu studio' : 'Criar sua conta'}
          </h2>
          <p className="surgir mb-6 mt-1 text-suave" style={atraso(4)}>
            {modo === 'entrar' ? 'Que bom te ver de novo.' : 'Leva menos de 15 minutos para eu começar a atender.'}
          </p>

          <Botao variante="secundario" onClick={google} className="surgir w-full" style={atraso(5)}>
            <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2c-2 1.5-4.5 2.4-7.2 2.4-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
            Entrar com Google
          </Botao>

          <div className="my-6 flex items-center gap-3 text-xs text-suave">
            <span className="h-px flex-1 bg-linha" /> ou com e-mail <span className="h-px flex-1 bg-linha" />
          </div>

          <form onSubmit={enviar} className="space-y-4">
            <Campo rotulo="E-mail">
              <Entrada type="email" autoComplete="email" required value={email} placeholder="voce@seustudio.com" onChange={(e) => setEmail(e.target.value)} />
            </Campo>
            <Campo rotulo="Senha" dica={modo === 'criar' ? 'Pelo menos 8 caracteres.' : undefined}>
              <Entrada type="password" autoComplete={modo === 'entrar' ? 'current-password' : 'new-password'}
                minLength={modo === 'criar' ? 8 : undefined} required value={senha} onChange={(e) => setSenha(e.target.value)} />
            </Campo>
            {erro && <Aviso tipo="erro">{erro}</Aviso>}
            {aviso && <Aviso tipo="ok">{aviso}</Aviso>}
            <Botao type="submit" carregando={carregando} className="h-14 w-full text-base">
              {modo === 'entrar' ? 'Entrar' : 'Criar minha conta'}
            </Botao>
          </form>

          <button className="mt-5 w-full text-center text-sm font-semibold text-rose-500" onClick={() => { setModo(modo === 'entrar' ? 'criar' : 'entrar'); setErro(null) }}>
            {modo === 'entrar' ? 'Ainda não tem conta? Criar agora' : 'Já tenho conta. Entrar'}
          </button>

          <p className="mt-12 text-center text-[11px] tracking-wide text-suave/70">by Nexla</p>
        </div>
      </div>
    </div>
  )
}
