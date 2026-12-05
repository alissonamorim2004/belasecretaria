import type { Categoria } from './tipos'

export interface Sugestao {
  nome: string
  categoria: Categoria
  manutencao?: boolean
  /** nome do serviço oferecido no retorno */
  retorno?: string
  dias?: number
}

// Preço e duração ficam em branco: ela preenche.
export const SUGESTOES: Record<Categoria, Sugestao[]> = {
  cilios: [
    { nome: 'Fio a fio', categoria: 'cilios', manutencao: true, retorno: 'Manutenção de cílios', dias: 21 },
    { nome: 'Volume brasileiro', categoria: 'cilios', manutencao: true, retorno: 'Manutenção de cílios', dias: 21 },
    { nome: 'Volume russo', categoria: 'cilios', manutencao: true, retorno: 'Manutenção de cílios', dias: 21 },
    { nome: 'Manutenção de cílios', categoria: 'cilios', manutencao: true, retorno: 'Manutenção de cílios', dias: 21 },
  ],
  unhas: [
    { nome: 'Alongamento em gel', categoria: 'unhas', manutencao: true, retorno: 'Manutenção de unhas', dias: 21 },
    { nome: 'Alongamento em fibra', categoria: 'unhas', manutencao: true, retorno: 'Manutenção de unhas', dias: 21 },
    { nome: 'Banho de gel', categoria: 'unhas', manutencao: true, retorno: 'Manutenção de unhas', dias: 21 },
    { nome: 'Manutenção de unhas', categoria: 'unhas', manutencao: true, retorno: 'Manutenção de unhas', dias: 21 },
    { nome: 'Esmaltação', categoria: 'unhas' },
  ],
  sobrancelha: [
    { nome: 'Design de sobrancelha', categoria: 'sobrancelha', manutencao: true, retorno: 'Design de sobrancelha', dias: 20 },
    { nome: 'Design com henna', categoria: 'sobrancelha', manutencao: true, retorno: 'Design com henna', dias: 20 },
    { nome: 'Brow lamination', categoria: 'sobrancelha', manutencao: true, retorno: 'Brow lamination', dias: 45 },
  ],
  outro: [],
}
