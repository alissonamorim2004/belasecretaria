import type { ReactNode } from 'react'

function Svg({ children, tamanho = 22, traco = 1.8 }: { children: ReactNode; tamanho?: number; traco?: number }) {
  return (
    <svg width={tamanho} height={tamanho} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={traco}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden>{children}</svg>
  )
}
type P = { tamanho?: number }

export const IconeCasa = (p: P) => <Svg {...p}><path d="M4 10.2 12 4l8 6.2V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z" /></Svg>
export const IconeAgenda = (p: P) => <Svg {...p}><rect x="3.5" y="5" width="17" height="15" rx="3.5" /><path d="M8 3v4M16 3v4M3.5 10h17" /><circle cx="8.5" cy="14.5" r=".6" fill="currentColor" /><circle cx="12" cy="14.5" r=".6" fill="currentColor" /></Svg>
export const IconeClientes = (p: P) => <Svg {...p}><circle cx="9" cy="8.5" r="3.5" /><path d="M2.8 19.5c.9-3.3 3.3-5.2 6.2-5.2s5.3 1.9 6.2 5.2" /><path d="M15.5 5.2a3.4 3.4 0 0 1 0 6.6M18 14.6c1.6.7 2.7 2.4 3.2 4.9" /></Svg>
export const IconeEspera = (p: P) => <Svg {...p}><path d="M7 3.5h10M7 20.5h10" /><path d="M8 3.5c0 4.5 8 4.5 8 8.5s-8 4-8 8.5M16 3.5c0 2-1.4 3.3-3 4.4" /></Svg>
export const IconeAjustes = (p: P) => <Svg {...p}><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2.2" /><circle cx="9" cy="17" r="2.2" /></Svg>
export const IconeMais = (p: P) => <Svg traco={2.2} {...p}><path d="M12 5v14M5 12h14" /></Svg>
export const IconeRaio = (p: P) => <Svg {...p}><path d="M13 3 5 13.5h6L10 21l8-10.5h-6z" /></Svg>
export const IconeBloqueio = (p: P) => <Svg {...p}><circle cx="12" cy="12" r="8.5" /><path d="m6 6 12 12" /></Svg>
export const IconePergunta = (p: P) => <Svg {...p}><path d="M9.3 9a2.8 2.8 0 0 1 5.4 1c0 2-2.7 2.4-2.7 4" /><circle cx="12" cy="17.6" r=".7" fill="currentColor" /></Svg>
export const IconePix = (p: P) => <Svg {...p}><path d="m12 3.5 8.5 8.5-8.5 8.5L3.5 12z" /><path d="m8.5 12 3.5-3.5 3.5 3.5-3.5 3.5z" /></Svg>
export const IconePausa = (p: P) => <Svg traco={2.2} {...p}><path d="M9 6v12M15 6v12" /></Svg>
export const IconePlay = (p: P) => <Svg {...p}><path d="M8 5.5v13l10.5-6.5z" fill="currentColor" /></Svg>
export const IconeSeta = ({ tamanho = 20, dir = 'direita' }: P & { dir?: 'direita' | 'esquerda' }) =>
  <Svg tamanho={tamanho}>{dir === 'direita' ? <path d="m9 5 7 7-7 7" /> : <path d="m15 5-7 7 7 7" />}</Svg>
export const IconeFechar = (p: P) => <Svg {...p}><path d="M6 6l12 12M18 6 6 18" /></Svg>
export const IconeCadeado = (p: P) => <Svg {...p}><rect x="5" y="10.5" width="14" height="9.5" rx="2.5" /><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" /></Svg>
export const IconeBrilho = (p: P) => <Svg {...p}><path d="M12 3.5c.6 4.2 1.8 5.4 6 6-4.2.6-5.4 1.8-6 6-.6-4.2-1.8-5.4-6-6 4.2-.6 5.4-1.8 6-6z" fill="currentColor" stroke="none" /><path d="M18.5 15.5c.3 1.6.8 2.1 2.3 2.4-1.5.3-2 .8-2.3 2.4-.3-1.6-.8-2.1-2.3-2.4 1.5-.3 2-.8 2.3-2.4z" fill="currentColor" stroke="none" /></Svg>
export const IconeBusca = (p: P) => <Svg {...p}><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4 4" /></Svg>
