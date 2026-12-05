import { Navigate, Route, Routes } from 'react-router-dom'
import Layout from './components/Layout'
import { Aviso, Botao, TelaCarregando } from './components/ui'
import { configurado } from './lib/supabase'
import Agenda from './pages/agenda/Agenda'
import Clientes from './pages/Clientes'
import Configuracoes from './pages/Configuracoes'
import Configurar from './pages/configurar/Configurar'
import { ETAPA_FINAL } from './pages/configurar/etapas'
import Inicio from './pages/Inicio'
import ListaEspera from './pages/ListaEspera'
import Login from './pages/Login'
import { useStudio } from './state/studio'

export default function App() {
  const { session, carregando, studio, erro, recarregar, sair } = useStudio()

  if (!configurado) {
    return (
      <div className="mx-auto max-w-md p-6">
        <Aviso tipo="erro">Configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY no arquivo .env.</Aviso>
      </div>
    )
  }
  if (carregando) return <TelaCarregando />
  if (!session) return <Login />
  if (!studio) {
    return (
      <div className="mx-auto flex max-w-md flex-col gap-4 p-6">
        <Aviso tipo="erro">Não foi possível carregar seu studio. {erro}</Aviso>
        <Botao onClick={() => recarregar()}>Tentar de novo</Botao>
        <Botao variante="fantasma" onClick={sair}>Sair</Botao>
      </div>
    )
  }

  const configurando = studio.onboarding_etapa < ETAPA_FINAL
  return (
    <Routes>
      <Route path="/configurar" element={<Configurar />} />
      {configurando ? (
        <Route path="*" element={<Navigate to="/configurar" replace />} />
      ) : (
        <Route element={<Layout />}>
          <Route index element={<Inicio />} />
          <Route path="agenda" element={<Agenda />} />
          <Route path="clientes" element={<Clientes />} />
          <Route path="espera" element={<ListaEspera />} />
          <Route path="configuracoes/*" element={<Configuracoes />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      )}
    </Routes>
  )
}
