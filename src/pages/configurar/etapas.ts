export interface EtapaProps {
  aoConcluir: () => void
  rotuloBotao: string
  /** true dentro de Configurações (edição), false no assistente */
  edicao?: boolean
}

/** Configuração inicial termina na etapa 10 (depois de "Instalar no celular") */
export const ETAPA_FINAL = 10
