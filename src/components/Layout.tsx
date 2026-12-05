import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useStudioPronto } from '../state/studio'
import { IconeAgenda, IconeAjustes, IconeCasa, IconeClientes, IconeEspera } from './icones'
import { MarcaBela, cx } from './ui'

const itens = [
  { to: '/', rotulo: 'Início', icone: IconeCasa, fim: true },
  { to: '/agenda', rotulo: 'Agenda', icone: IconeAgenda },
  { to: '/clientes', rotulo: 'Clientes', icone: IconeClientes },
  { to: '/espera', rotulo: 'Espera', icone: IconeEspera },
  { to: '/configuracoes', rotulo: 'Ajustes', icone: IconeAjustes },
]

/** Telas que aproveitam a largura toda no computador; as outras ficam numa coluna de leitura. */
const LARGAS = ['', 'agenda']

export default function Layout() {
  const { studio } = useStudioPronto()
  const { pathname } = useLocation()
  const secao = pathname.split('/')[1]
  const larga = LARGAS.includes(secao)

  return (
    <div className="flex min-h-dvh flex-col lg:pl-64">
      {/* barra lateral (computador) */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col border-r border-linha/70 bg-superficie/60 px-4 py-7 backdrop-blur-xl lg:flex">
        <div className="flex items-center gap-3 px-2">
          <MarcaBela tamanho={42} />
          <div className="min-w-0">
            <p className="font-serif text-[1.6rem] leading-none">Bela</p>
            <p className="mt-1 truncate text-xs text-suave">{studio.nome_studio || 'seu studio'}</p>
          </div>
        </div>
        <nav className="mt-9 space-y-1">
          {itens.map(({ to, rotulo, icone: Icone, fim }) => (
            <NavLink key={to} to={to} end={fim}
              className={({ isActive }) => cx(
                'flex h-12 items-center gap-3 rounded-2xl px-3.5 text-[15px] font-semibold transition',
                isActive ? 'esmalte' : 'text-tinta/70 hover:bg-nude-100 hover:text-tinta')}>
              <Icone tamanho={20} />
              {rotulo}
            </NavLink>
          ))}
        </nav>
        <p className="mt-auto px-2 text-[11px] tracking-wide text-suave/70">by Nexla</p>
      </aside>

      <main key={secao}
        className={cx(
          'safe-top mx-auto w-full flex-1 px-5 pb-32 [--topo:1.75rem] md:px-8 md:[--topo:2.5rem] lg:px-10 lg:pb-14',
          larga ? 'max-w-2xl md:max-w-3xl lg:max-w-6xl' : 'max-w-2xl md:max-w-3xl')}>
        <Outlet />
        <p className="mt-12 text-center text-[11px] tracking-wide text-suave/70 lg:hidden">
          Bela · {studio.nome_studio || 'seu studio'} · by Nexla
        </p>
      </main>

      {/* dock flutuante (celular e tablet) */}
      <nav className="safe-bottom fixed inset-x-0 bottom-0 z-40 px-4 [--base:0.75rem] lg:hidden">
        <div className="mx-auto flex max-w-md items-center justify-between rounded-full bg-[#1f1214]/92 p-1.5 shadow-[0_18px_40px_-14px_rgb(31_18_20/0.7)] ring-1 ring-white/10 backdrop-blur-xl">
          {itens.map(({ to, rotulo, icone: Icone, fim }) => (
            <NavLink key={to} to={to} end={fim} aria-label={rotulo}
              className={({ isActive }) =>
                `flex h-12 min-w-0 items-center justify-center gap-2 rounded-full transition-all duration-300 ${isActive
                  ? 'flex-[1.9] bg-pessego px-3 text-vinho'
                  : 'flex-1 text-[#fbeee8]/65 active:text-[#fbeee8]'}`}>
              {({ isActive }) => (
                <>
                  <Icone tamanho={21} />
                  {isActive && <span className="truncate text-[13px] font-semibold">{rotulo}</span>}
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  )
}
