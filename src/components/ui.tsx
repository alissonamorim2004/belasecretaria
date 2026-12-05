import { useEffect, type ButtonHTMLAttributes, type ComponentProps, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

type Variante = 'primario' | 'secundario' | 'fantasma' | 'perigo'

export function Botao({
  variante = 'primario', carregando, className, children, disabled, ...p
}: ButtonHTMLAttributes<HTMLButtonElement> & { variante?: Variante; carregando?: boolean }) {
  const estilos: Record<Variante, string> = {
    primario: 'bg-rose-500 text-white active:bg-rose-600 shadow-sm shadow-rose-200',
    secundario: 'bg-superficie text-tinta border border-linha active:bg-nude-100',
    fantasma: 'text-rose-600 active:bg-rose-50',
    perigo: 'bg-superficie text-[#b4473d] border border-[#f0d2ce] active:bg-[#fbeeec]',
  }
  return (
    <button
      {...p}
      disabled={disabled || carregando}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-2xl px-4 h-12 font-medium transition',
        'disabled:opacity-50 disabled:pointer-events-none',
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
    <div className="flex h-full items-center justify-center">
      <Spinner />
    </div>
  )
}

export function Campo({ rotulo, dica, erro, children, className }: {
  rotulo?: ReactNode; dica?: ReactNode; erro?: string | null; children: ReactNode; className?: string
}) {
  return (
    <label className={cx('block', className)}>
      {rotulo && <span className="mb-1.5 block text-sm font-medium text-tinta">{rotulo}</span>}
      {children}
      {dica && !erro && <span className="mt-1 block text-xs text-suave">{dica}</span>}
      {erro && <span className="mt-1 block text-xs text-[#b4473d]">{erro}</span>}
    </label>
  )
}

const baseInput =
  'w-full rounded-xl border border-linha bg-superficie px-3.5 h-12 outline-none transition ' +
  'focus:border-rose-300 focus:ring-4 focus:ring-rose-100 placeholder:text-suave/70'

export function Entrada({ className, ...p }: ComponentProps<'input'>) {
  return <input {...p} className={cx(baseInput, className)} />
}

export function Selecao({ className, children, ...p }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...p} className={cx(baseInput, 'appearance-none bg-[length:12px] pr-9', className)}
      style={{ backgroundImage: 'url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 viewBox=%270 0 12 8%27%3E%3Cpath d=%27M1 1l5 5 5-5%27 fill=%27none%27 stroke=%27%238b7b80%27 stroke-width=%271.5%27/%3E%3C/svg%3E")', backgroundRepeat: 'no-repeat', backgroundPosition: 'right 14px center' }}>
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
      disabled={desabilitado}
      onClick={() => onChange(!ligado)}
      className="flex w-full items-center justify-between gap-4 py-2 text-left disabled:opacity-50"
    >
      <span>
        <span className="block font-medium">{rotulo}</span>
        {descricao && <span className="block text-sm text-suave">{descricao}</span>}
      </span>
      <span className={cx('relative h-7 w-12 shrink-0 rounded-full transition', ligado ? 'bg-rose-400' : 'bg-nude-200')}>
        <span className={cx('absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all', ligado ? 'left-[22px]' : 'left-0.5')} />
      </span>
    </button>
  )
}

export function Cartao({ children, className, onClick }: { children: ReactNode; className?: string; onClick?: () => void }) {
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag onClick={onClick} className={cx('block w-full rounded-3xl border border-linha bg-superficie p-4 text-left', onClick && 'active:bg-nude-100', className)}>
      {children}
    </Tag>
  )
}

export function Titulo({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <div className="mb-5">
      <h1 className="font-serif text-[2rem] leading-tight font-semibold text-tinta">{children}</h1>
      {sub && <p className="mt-1 text-suave">{sub}</p>}
    </div>
  )
}

export function Chip({ ativo, children, onClick, className }: { ativo?: boolean; children: ReactNode; onClick?: () => void; className?: string }) {
  return (
    <button type="button" onClick={onClick}
      className={cx('rounded-full border px-3.5 h-10 text-sm font-medium transition',
        ativo ? 'border-rose-400 bg-rose-50 text-rose-700' : 'border-linha bg-superficie text-tinta active:bg-nude-100', className)}>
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
      <div className="absolute inset-0 bg-tinta/30 backdrop-blur-[2px]" onClick={onFechar} />
      <div className="safe-bottom relative max-h-[92dvh] w-full overflow-y-auto rounded-t-[28px] bg-fundo p-5 pt-3 shadow-2xl sm:max-w-lg sm:rounded-[28px]">
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-nude-200 sm:hidden" />
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="font-serif text-2xl font-semibold">{titulo}</h2>
          <button onClick={onFechar} className="grid h-9 w-9 place-items-center rounded-full bg-nude-100 text-suave" aria-label="Fechar">✕</button>
        </div>
        {children}
      </div>
    </div>
  )
}

export function Aviso({ tipo = 'info', children }: { tipo?: 'info' | 'erro' | 'ok'; children: ReactNode }) {
  const c = { info: 'bg-nude-100 text-tinta', erro: 'bg-[#fbeeec] text-[#9b3a31]', ok: 'bg-[#edf5ef] text-[#2f6b47]' }[tipo]
  return <div className={cx('rounded-2xl px-4 py-3 text-sm', c)}>{children}</div>
}

export function Cadeado({ children = 'Disponível na Bela Completa' }: { children?: ReactNode }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-dashed border-rose-200 bg-rose-50/60 px-4 py-3 text-sm text-rose-700">
      <span aria-hidden>🔒</span>
      <span>{children}</span>
    </div>
  )
}

export function Vazio({ children }: { children: ReactNode }) {
  return <div className="rounded-3xl border border-dashed border-linha px-5 py-8 text-center text-suave">{children}</div>
}

export function PontoStatus({ cor }: { cor: string }) {
  return <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: cor }} />
}
