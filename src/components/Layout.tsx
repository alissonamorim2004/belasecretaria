import type { ReactNode } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { useStudioPronto } from '../state/studio'

const itens = [
  { to: '/', rotulo: 'Início', icone: IconeCasa, fim: true },
  { to: '/agenda', rotulo: 'Agenda', icone: IconeAgenda },
  { to: '/clientes', rotulo: 'Clientes', icone: IconeClientes },
  { to: '/espera', rotulo: 'Espera', icone: IconeEspera },
  { to: '/configuracoes', rotulo: 'Ajustes', icone: IconeAjustes },
]

export default function Layout() {
  const { studio } = useStudioPronto()
  return (
    <div className="mx-auto flex min-h-full max-w-2xl flex-col">
      <main className="safe-top flex-1 px-5 pb-28 pt-6">
        <Outlet />
        <p className="mt-10 text-center text-xs text-suave/70">
          Bela · {studio.nome_studio || 'seu studio'} · <span className="tracking-wide">by Nexla</span>
        </p>
      </main>
      <nav className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-linha bg-superficie/95 backdrop-blur">
        <div className="mx-auto grid max-w-2xl grid-cols-5">
          {itens.map(({ to, rotulo, icone: Icone, fim }) => (
            <NavLink key={to} to={to} end={fim}
              className={({ isActive }) =>
                `flex flex-col items-center gap-1 py-2.5 text-[11px] font-medium ${isActive ? 'text-rose-600' : 'text-suave'}`}>
              <Icone />
              {rotulo}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  )
}

function Svg({ children }: { children: ReactNode }) {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden>{children}</svg>
  )
}
function IconeCasa() { return <Svg><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V20h14V9.5" /><path d="M10 20v-5h4v5" /></Svg> }
function IconeAgenda() { return <Svg><rect x="3.5" y="5" width="17" height="15.5" rx="3" /><path d="M8 3v4M16 3v4M3.5 10h17" /></Svg> }
function IconeClientes() { return <Svg><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5" /><path d="M16 4.8a3.5 3.5 0 0 1 0 6.4M18.5 14.8c1.5.8 2.5 2.6 3 5.2" /></Svg> }
function IconeEspera() { return <Svg><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></Svg> }
function IconeAjustes() { return <Svg><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" /></Svg> }
