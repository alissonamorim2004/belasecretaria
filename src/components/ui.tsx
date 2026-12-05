import { useEffect, type ButtonHTMLAttributes, type ComponentProps, type CSSProperties, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import { IconeCadeado, IconeFechar } from './icones'

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

/** atraso da animação de entrada (em passos de 70 ms) */
export const atraso = (i: number) => ({ '--i': i }) as CSSProperties

type Variante = 'primario' | 'secundario' | 'fantasma' | 'perigo' | 'vidro'

export function Botao({
  variante = 'primario', carregando, className, children, disabled, ...p
}: ButtonHTMLAttributes<HTMLButtonElement> & { variante?: Variante; carregando?: boolean }) {
  const estilos: Record<Variante, string> = {
    primario: 'botao-vinho text-[#fff4ef]',
    secundario: 'papel text-tinta ring-1 ring-linha active:bg-nude-100',
    fantasma: 'text-rose-500 active:bg-rose-50',
    perigo: 'papel text-[#b0352c] ring-1 ring-[#f0cfc9] active:bg-[#fbeeec]',
    vidro: 'bg-white/12 text-current ring-1 ring-white/25 backdrop-blur active:bg-white/20',
  }
  return (
    <button
      {...p}
      disabled={disabled || carregando}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-full px-5 h-12 font-semibold tracking-[-0.01em] transition',
        'active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none',
        estilos[variante], className)}
    >
      {carregando && <Spinner pequeno />}
      {children}
    </button>
  )
}

export function Spinner({ pequeno }: { pequeno?: boolean }) {
  return (
    <span
      className={cx('inline-block animate-spin rounded-full border-2 border-current border-r-transparent',
        pequeno ? 'h-4 w-4' : 'h-7 w-7 text-rose-400')}
    />
  )
}

export function TelaCarregando() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4">
      <MarcaBela tamanho={56} />
      <Spinner />
    </div>
  )
}

/** Monograma da Bela */
export function MarcaBela({ tamanho = 44, clara }: { tamanho?: number; clara?: boolean }) {
  return (
    <span
      className={cx('grid shrink-0 place-items-center rounded-[34%] font-serif leading-none', clara ? 'bg-[#fbeee8] text-vinho' : 'esmalte')}
      style={{ width: tamanho, height: tamanho, fontSize: tamanho * 0.58 }}
      aria-hidden
    >
      <span style={{ transform: 'translateY(4%)' }}>B</span>
    </span>
  )
}

export function Campo({ rotulo, dica, erro, children, className }: {
  rotulo?: ReactNode; dica?: ReactNode; erro?: string | null; children: ReactNode; className?: string
}) {
  return (
    <label className={cx('block', className)}>
      {rotulo && <span className="mb-1.5 block text-[13px] font-semibold text-tinta/80">{rotulo}</span>}
      {children}
      {dica && !erro && <span className="mt-1.5 block text-xs text-suave">{dica}</span>}
      {erro && <span className="mt-1.5 block text-xs text-[#b0352c]">{erro}</span>}
    </label>
  )
}

const baseInput =
  'w-full rounded-2xl border border-linha bg-superficie px-4 h-12 outline-none transition ' +
  'shadow-[inset_0_1px_2px_rgb(94_11_34/0.05)] ' +
  'focus:border-rose-300 focus:ring-4 focus:ring-rose-100 placeholder:text-suave/60'

export function Entrada({ className, ...p }: ComponentProps<'input'>) {
  return <input {...p} className={cx(baseInput, className)} />
}

export function Selecao({ className, children, ...p }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...p} className={cx(baseInput, 'appearance-none bg-[length:12px] pr-9', className)}
      style={{ backgroundImage: 'url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 viewBox=%270 0 12 8%27%3E%3Cpath d=%27M1 1l5 5 5-5%27 fill=%27none%27 stroke=%27%238a7470%27 stroke-width=%271.6%27/%3E%3C/svg%3E")', backgroundRepeat: 'no-repeat', backgroundPosition: 'right 16px center' }}>
      {children}
    </select>
  )
}

export function AreaTexto({ className, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...p} className={cx(baseInput, 'h-auto min-h-24 py-3 leading-relaxed', className)} />
}

export function Interruptor({ ligado, onChange, rotulo, descricao, desabilitado }: {
  ligado: boolean; onChange: (v: boolean) => void; rotulo: ReactNode; descricao?: ReactNode; desabilitado?: boolean
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={ligado}
      disabled={desabilitado}
      onClick={() => onChange(!ligado)}
      className="flex w-full items-center justify-between gap-4 py-2 text-left disabled:opacity-50"
    >
      <span>
        <span className="block font-semibold">{rotulo}</span>
        {descricao && <span className="mt-0.5 block text-sm text-suave">{descricao}</span>}
      </span>
      <span className={cx('relative h-7 w-12 shrink-0 rounded-full transition-colors', ligado ? 'botao-vinho' : 'bg-nude-200')}>
        <span className={cx('absolute top-0.5 h-6 w-6 rounded-full bg-white shadow-md transition-all', ligado ? 'left-[22px]' : 'left-0.5')} />
      </span>
    </button>
  )
}

export function Cartao({ children, className, onClick, style }: { children: ReactNode; className?: string; onClick?: () => void; style?: CSSProperties }) {
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag onClick={onClick} style={style}
      className={cx('papel block w-full rounded-[22px] p-4 text-left transition', onClick && 'active:scale-[0.99] active:bg-nude-100', className)}>
      {children}
    </Tag>
  )
}

export function Titulo({ children, sub, sobre }: { children: ReactNode; sub?: ReactNode; sobre?: ReactNode }) {
  return (
    <div className="surgir mb-6">
      {sobre && <p className="rotulo-sobre mb-2 text-rose-400">{sobre}</p>}
      <h1 className="font-serif text-[2.5rem] leading-[1.02] tracking-[-0.02em] text-tinta">{children}</h1>
      {sub && <p className="mt-2 text-suave">{sub}</p>}
    </div>
  )
}

export function Chip({ ativo, children, onClick, className }: { ativo?: boolean; children: ReactNode; onClick?: () => void; className?: string }) {
  return (
    <button type="button" onClick={onClick}
      className={cx('inline-flex items-center gap-1.5 rounded-full px-4 h-10 text-sm font-semibold transition active:scale-[0.97]',
        ativo ? 'botao-vinho text-[#fff4ef]' : 'papel text-tinta ring-1 ring-linha', className)}>
      {children}
    </button>
  )
}

/** Gaveta que sobe de baixo (no celular) / modal centralizado (no computador) */
export function Gaveta({ aberta, onFechar, titulo, children }: {
  aberta: boolean; onFechar: () => void; titulo?: ReactNode; children: ReactNode
}) {
  useEffect(() => {
    if (!aberta) return
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onFechar()
    document.addEventListener('keydown', esc)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', esc)
      document.body.style.overflow = ''
    }
  }, [aberta, onFechar])
  if (!aberta) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <div className="absolute inset-0 bg-[#1f1214]/45 backdrop-blur-[3px]" onClick={onFechar} />
      <div className="safe-bottom surgir relative max-h-[92dvh] w-full overflow-y-auto rounded-t-[32px] bg-fundo px-5 pt-3 shadow-2xl [--base:1.25rem] sm:max-w-lg sm:rounded-[32px] sm:pt-5">
        <div className="mx-auto mb-4 h-1.5 w-11 rounded-full bg-nude-300/70 sm:hidden" />
        <div className="mb-5 flex items-center justify-between gap-3">
          <h2 className="font-serif text-[1.75rem] leading-tight tracking-[-0.01em]">{titulo}</h2>
          <button onClick={onFechar} className="papel grid h-10 w-10 place-items-center rounded-full text-suave" aria-label="Fechar"><IconeFechar tamanho={18} /></button>
        </div>
        {children}
      </div>
    </div>
  )
}

export function Aviso({ tipo = 'info', children }: { tipo?: 'info' | 'erro' | 'ok'; children: ReactNode }) {
  const c = {
    info: 'bg-champanhe/45 text-tinta ring-1 ring-champanhe',
    erro: 'bg-[#fbebe8] text-[#93302a] ring-1 ring-[#f2cdc6]',
    ok: 'bg-[#e8f3ec] text-[#2b6646] ring-1 ring-[#cfe6d8]',
  }[tipo]
  return <div className={cx('rounded-2xl px-4 py-3 text-sm leading-relaxed', c)}>{children}</div>
}

export function Cadeado({ children = 'Disponível na Bela Completa' }: { children?: ReactNode }) {
  return (
    <div className="flex items-center gap-3 rounded-[22px] border border-dashed border-rose-200 bg-rose-50/70 px-4 py-3.5 text-sm text-rose-600">
      <span className="grid h-8 w-8 place-items-center rounded-full bg-rose-100"><IconeCadeado tamanho={16} /></span>
      <span>{children}</span>
    </div>
  )
}

export function Vazio({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-[22px] border border-dashed border-nude-300 px-5 py-9 text-center text-suave">
      <span className="mx-auto mb-3 block h-1.5 w-1.5 rounded-full bg-pessego shadow-[0_0_0_6px_rgb(245_173_146/0.25)]" />
      {children}
    </div>
  )
}

export function PontoStatus({ cor }: { cor: string }) {
  return <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full ring-2 ring-white" style={{ background: cor }} />
}

/** Avatar com a inicial, cor estável por nome */
const TONS = ['#f5ad92', '#ecd6b4', '#e8b3ae', '#cfe0d4', '#d9cdea', '#f2c6a0']
export function Avatar({ nome, tamanho = 42 }: { nome?: string | null; tamanho?: number }) {
  const n = (nome || '?').trim()
  const tom = TONS[[...n].reduce((s, ch) => s + ch.charCodeAt(0), 0) % TONS.length]
  return (
    <span className="grid shrink-0 place-items-center rounded-full font-serif text-vinho"
      style={{ width: tamanho, height: tamanho, background: tom, fontSize: tamanho * 0.45 }} aria-hidden>
      {n.charAt(0).toUpperCase()}
    </span>
  )
}

/** Título de seção */
export function Secao({ titulo, acao, children, className, style }: {
  titulo: ReactNode; acao?: ReactNode; children: ReactNode; className?: string; style?: CSSProperties
}) {
  return (
    <section className={cx('surgir', className)} style={style}>
      <div className="mb-3 flex items-baseline justify-between">
        <h2 className="font-serif text-[1.45rem] tracking-[-0.01em]">{titulo}</h2>
        {acao}
      </div>
      {children}
    </section>
  )
}
