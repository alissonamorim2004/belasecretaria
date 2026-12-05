import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const configurado = Boolean(url && key)

export const supabase = createClient(url ?? 'http://localhost:54321', key ?? 'anon', {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
})

export function fotoUrl(path: string) {
  return supabase.storage.from('bela-fotos').getPublicUrl(path).data.publicUrl
}

/** Resultado padrão das RPCs que devolvem {ok, erro, ...} */
export type RpcResult<T = Record<string, unknown>> = { ok: boolean; erro?: string } & T

const MENSAGENS: Record<string, string> = {
  horario_ocupado: 'Esse horário não está mais livre. Escolha outro.',
  servico_invalido: 'Escolha pelo menos um serviço.',
  telefone_invalido: 'Telefone inválido. Use DDD + número.',
  status_invalido: 'Esse agendamento não pode mais ser alterado.',
  nao_encontrado: 'Agendamento não encontrado.',
  sinal_pendente: 'O sinal ainda não foi pago.',
  valor_divergente: 'O valor do comprovante é menor que o sinal.',
  ainda_nao_aconteceu: 'Esse horário ainda não aconteceu.',
  recurso_indisponivel: 'Disponível na Bela Completa.',
  sem_permissao: 'Você não tem permissão para isso.',
  campo_protegido: 'Esse campo só pode ser alterado pela equipe da Bela.',
}

export function mensagemErro(e: unknown): string {
  if (!e) return 'Algo deu errado. Tente de novo.'
  if (typeof e === 'string') return MENSAGENS[e] ?? e
  const err = e as { message?: string; erro?: string }
  const chave = err.erro ?? err.message ?? ''
  for (const k of Object.keys(MENSAGENS)) if (chave.includes(k)) return MENSAGENS[k]
  return chave || 'Algo deu errado. Tente de novo.'
}

/** Chama uma RPC e lança erro amigável se der problema. */
export async function rpc<T = unknown>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw new Error(mensagemErro(error))
  return data as T
}
