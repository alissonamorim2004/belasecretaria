import { useState, type ReactElement } from 'react'
import { Link, Route, Routes, useNavigate, useParams } from 'react-router-dom'
import { Aviso, Botao, Titulo } from '../components/ui'
import { dataCurta } from '../lib/tempo'
import { useStudioPronto } from '../state/studio'
import EtapaFala from './configurar/EtapaFala'
import EtapaFotos from './configurar/EtapaFotos'
import EtapaHorarios from './configurar/EtapaHorarios'
import EtapaRegras from './configurar/EtapaRegras'
import EtapaServicos from './configurar/EtapaServicos'
import EtapaStudio from './configurar/EtapaStudio'
import { EtapaInstalar, EtapaTestar, EtapaWhatsapp } from './configurar/EtapasFinais'
import type { EtapaProps } from './configurar/etapas'

const SECOES: { id: string; titulo: string; desc: string; C: (p: EtapaProps) => ReactElement }[] = [
  { id: 'studio', titulo: 'Seu studio', desc: 'Nome, endereço e referência', C: EtapaStudio },
  { id: 'servicos', titulo: 'Serviços', desc: 'Preços, durações e manutenção', C: EtapaServicos },
  { id: 'fotos', titulo: 'Fotos', desc: 'Portfólio de cada serviço', C: EtapaFotos },
  { id: 'horarios', titulo: 'Horários', desc: 'Dias, faixas e intervalo', C: EtapaHorarios },
  { id: 'regras', titulo: 'Regras', desc: 'Atraso, remarcação e sinal', C: EtapaRegras },
  { id: 'fala', titulo: 'Jeito de falar', desc: 'Como a Bela conversa', C: EtapaFala },
  { id: 'whatsapp', titulo: 'WhatsApp', desc: 'Conectar ou reconectar o número', C: EtapaWhatsapp },
  { id: 'testar', titulo: 'Testar e ativar', desc: 'Converse com a Bela', C: EtapaTestar },
  { id: 'instalar', titulo: 'Instalar no celular', desc: 'Atalho na tela de início', C: EtapaInstalar },
]

export default function Configuracoes() {
  return (
    <Routes>
      <Route index element={<Lista />} />
      <Route path="agenda-celular" element={<AgendaCelular />} />
      <Route path=":secao" element={<Secao />} />
    </Routes>
  )
}

function Lista() {
  const { studio, sair } = useStudioPronto()
  const status = { configurando: 'Configurando', teste: 'Em teste', vencido: 'Teste encerrado', ativo: 'Ativo', pausado: 'Pausado', cancelado: 'Cancelado' }[studio.status]
  return (
    <div>
      <Titulo>Ajustes</Titulo>
      <div className="mb-5 rounded-3xl bg-nude-100 p-4">
        <p className="text-sm text-suave">Seu plano</p>
        <p className="font-serif text-2xl font-semibold">{studio.plano === 'completa' ? 'Bela Completa' : 'Bela'}</p>
        <p className="text-sm text-suave">
          {status}{studio.status === 'teste' && studio.trial_ate ? ` até ${dataCurta(studio.trial_ate)}` : ''}
        </p>
      </div>
      <div className="divide-y divide-linha overflow-hidden rounded-3xl border border-linha bg-superficie">
        {SECOES.map((s) => (
          <Link key={s.id} to={s.id} className="flex items-center px-4 py-3.5 active:bg-nude-100">
            <span className="flex-1">
              <span className="block font-medium">{s.titulo}</span>
              <span className="block text-sm text-suave">{s.desc}</span>
            </span>
            <span className="text-suave">›</span>
          </Link>
        ))}
        <Link to="agenda-celular" className="flex items-center px-4 py-3.5 active:bg-nude-100">
          <span className="flex-1">
            <span className="block font-medium">Ver a agenda no Google ou iPhone</span>
            <span className="block text-sm text-suave">Link de calendário só de leitura</span>
          </span>
          <span className="text-suave">›</span>
        </Link>
      </div>
      <Botao variante="fantasma" onClick={sair} className="mt-6 w-full">Sair da conta</Botao>
    </div>
  )
}

function Voltar() {
  return <Link to="/configuracoes" className="mb-4 inline-block text-sm text-rose-600">‹ Ajustes</Link>
}

function Secao() {
  const { secao } = useParams()
  const navigate = useNavigate()
  const [salvo, setSalvo] = useState(false)
  const s = SECOES.find((x) => x.id === secao)
  if (!s) return <Aviso tipo="erro">Seção não encontrada.</Aviso>
  const { C } = s
  return (
    <div>
      <Voltar />
      <Titulo>{s.titulo}</Titulo>
      {salvo && <div className="mb-4"><Aviso tipo="ok">Salvo! A Bela já está usando as mudanças.</Aviso></div>}
      <C edicao rotuloBotao={['instalar', 'whatsapp', 'testar'].includes(s.id) ? 'Voltar' : 'Salvar'}
        aoConcluir={() => {
          if (['instalar', 'whatsapp', 'testar'].includes(s.id)) navigate('/configuracoes')
          else { setSalvo(true); window.scrollTo({ top: 0, behavior: 'smooth' }) }
        }} />
    </div>
  )
}

function AgendaCelular() {
  const { studio } = useStudioPronto()
  const [copiado, setCopiado] = useState(false)
  const base = import.meta.env.VITE_SUPABASE_URL as string
  const link = `${base}/functions/v1/bela-ics?t=${studio.ics_token ?? ''}`
  return (
    <div className="space-y-4">
      <Voltar />
      <Titulo sub="Seus agendamentos aparecem no calendário do celular. Só leitura: para mudar, use a Bela.">Agenda no celular</Titulo>
      <Aviso>Este link fica disponível na próxima atualização da Bela.</Aviso>
      <div className="break-all rounded-2xl border border-linha bg-superficie p-3 font-mono text-xs">{link}</div>
      <Botao className="w-full" onClick={async () => { await navigator.clipboard.writeText(link); setCopiado(true) }}>
        {copiado ? 'Copiado ✓' : 'Copiar link'}
      </Botao>
      <div className="space-y-3 text-sm text-suave">
        <p><b className="text-tinta">Google Agenda:</b> no computador, abra calendar.google.com → Outras agendas → + → Do URL → cole o link.</p>
        <p><b className="text-tinta">iPhone:</b> Ajustes → Calendário → Contas → Adicionar conta → Outra → Adicionar calendário assinado → cole o link.</p>
      </div>
    </div>
  )
}
