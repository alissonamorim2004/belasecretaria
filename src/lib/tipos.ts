export type Plano = 'bela' | 'completa'
export type StatusStudio = 'configurando' | 'teste' | 'vencido' | 'ativo' | 'pausado' | 'cancelado'
export type Categoria = 'unhas' | 'cilios' | 'sobrancelha' | 'outro'
export type StatusAgendamento =
  | 'pendente_sinal' | 'agendado' | 'confirmado' | 'concluido' | 'faltou' | 'cancelado'

export interface Recursos {
  atendimento: boolean
  sinal: boolean
  lista_espera: boolean
  retorno: boolean
  numeros_mes: boolean
  [k: string]: boolean
}

export interface Studio {
  id: string
  owner_id: string
  slug: string
  nome_studio: string
  nome_profissional: string
  telefone_whatsapp: string | null
  endereco: string | null
  referencia: string | null
  timezone: string
  apresentacao: 'bela' | 'tom_dela'
  usa_emoji: boolean
  chama_de_amor: boolean
  jeito_de_falar: string | null
  intervalo_entre_min: number
  antecedencia_min_h: number
  janela_agenda_dias: number
  tolerancia_atraso_min: number
  antecedencia_remarcar_h: number
  sinal_ativo: boolean
  sinal_valor: number | null
  pix_tipo: 'cpf' | 'cnpj' | 'email' | 'telefone' | 'aleatoria' | null
  pix_chave: string | null
  pix_nome: string | null
  plano: Plano
  status: StatusStudio
  bela_pausada: boolean
  trial_ate: string | null
  onboarding_etapa: number
  evolution_instance: string | null
  evolution_status: 'desconectado' | 'aguardando' | 'conectado'
  ics_token: string | null
  recursos: Recursos
  is_admin: boolean
}

export interface Servico {
  id: string
  studio_id: string
  nome: string
  categoria: Categoria
  descricao: string | null
  preco: number
  duracao_min: number
  manutencao_dias: number | null
  servico_manutencao_id: string | null
  ativo: boolean
  ordem: number
}

export interface Foto {
  id: string
  servico_id: string
  storage_path: string
  ordem: number
}

export interface Faixa {
  id?: string
  dia_semana: number
  inicio: string
  fim: string
}

export interface Bloqueio {
  id: string
  studio_id: string
  inicio: string
  fim: string
  motivo: string | null
}

export interface Cliente {
  id: string
  studio_id: string
  nome: string | null
  telefone: string
  observacoes: string | null
  ultimo_atendimento: string | null
  ultimo_servico_id: string | null
  proxima_manutencao: string | null
  created_at: string
}

export interface Agendamento {
  id: string
  studio_id: string
  cliente_id: string
  inicio: string
  fim: string
  ocupado_ate: string
  status: StatusAgendamento
  origem: 'bela' | 'manual' | 'central'
  valor_total: number
  sinal_status: 'nao_exige' | 'pendente' | 'pago' | 'expirado'
  sinal_valor: number | null
  sinal_expira_em: string | null
  sinal_comprovante_path: string | null
  confirmacao_enviada_em: string | null
  confirmado_em: string | null
  cancelado_motivo: string | null
  observacao: string | null
  clientes: { nome: string | null; telefone: string } | null
  agendamento_itens: { servico_id: string; preco: number; duracao_min: number; servicos: { nome: string } | null }[]
}

export const SELECT_AGENDAMENTO =
  '*, clientes(nome, telefone), agendamento_itens(servico_id, preco, duracao_min, servicos(nome))'

export const CATEGORIAS: { id: Categoria; nome: string }[] = [
  { id: 'cilios', nome: 'Cílios' },
  { id: 'unhas', nome: 'Unhas' },
  { id: 'sobrancelha', nome: 'Sobrancelha' },
  { id: 'outro', nome: 'Outros' },
]

export const STATUS_INFO: Record<StatusAgendamento, { nome: string; cor: string }> = {
  agendado: { nome: 'Aguardando confirmação', cor: 'var(--color-st-agendado)' },
  confirmado: { nome: 'Confirmado', cor: 'var(--color-st-confirmado)' },
  pendente_sinal: { nome: 'Sinal pendente', cor: 'var(--color-st-sinal)' },
  concluido: { nome: 'Concluído', cor: 'var(--color-st-concluido)' },
  faltou: { nome: 'Faltou', cor: 'var(--color-st-faltou)' },
  cancelado: { nome: 'Cancelado', cor: '#d6cccf' },
}
