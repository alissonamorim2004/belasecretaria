import { useEffect, useState, type ReactElement } from 'react'
import { useNavigate } from 'react-router-dom'
import { Aviso } from '../../components/ui'
import { useStudioPronto } from '../../state/studio'
import EtapaFala from './EtapaFala'
import EtapaFotos from './EtapaFotos'
import EtapaHorarios from './EtapaHorarios'
import EtapaRegras from './EtapaRegras'
import EtapaServicos from './EtapaServicos'
import EtapaStudio from './EtapaStudio'
import { EtapaInstalar, EtapaTestar, EtapaWhatsapp } from './EtapasFinais'
import { ETAPA_FINAL, type EtapaProps } from './etapas'

export const ETAPAS: { titulo: string; sub: string; C: (p: EtapaProps) => ReactElement }[] = [
  { titulo: 'Seu studio', sub: 'O básico que a Bela precisa saber.', C: EtapaStudio },
  { titulo: 'Serviços', sub: 'Preço e duração de cada um.', C: EtapaServicos },
  { titulo: 'Fotos', sub: 'Seus trabalhos, direto da galeria.', C: EtapaFotos },
  { titulo: 'Horários', sub: 'Quando você atende.', C: EtapaHorarios },
  { titulo: 'Regras', sub: 'Atrasos, remarcação e sinal.', C: EtapaRegras },
  { titulo: 'Jeito de falar', sub: 'Para a Bela soar como o seu studio.', C: EtapaFala },
  { titulo: 'Conectar o WhatsApp', sub: 'O número em que suas clientes chamam.', C: EtapaWhatsapp },
  { titulo: 'Testar a Bela', sub: 'Converse como se fosse uma cliente.', C: EtapaTestar },
  { titulo: 'Instalar no celular', sub: 'Pronto! Falta só isso.', C: EtapaInstalar },
]

export default function Configurar() {
  const { studio, atualizar } = useStudioPronto()
  const navigate = useNavigate()
  const etapa = Math.min(Math.max(studio.onboarding_etapa, 1), ETAPA_FINAL)
  const [erro, setErro] = useState<string | null>(null)

  useEffect(() => {
    if (etapa >= ETAPA_FINAL) navigate('/', { replace: true })
  }, [etapa, navigate])

  useEffect(() => { window.scrollTo(0, 0) }, [etapa])

  if (etapa >= ETAPA_FINAL) return null

  const ir = async (n: number) => {
    setErro(null)
    try {
      await atualizar({ onboarding_etapa: n })
    } catch (e) {
      setErro((e as Error).message)
    }
  }

  const { titulo, sub, C } = ETAPAS[etapa - 1]
  const total = ETAPAS.length

  return (
    <div className="safe-top mx-auto min-h-full max-w-xl px-5 pb-16 pt-5">
      <div className="mb-6 flex items-center gap-3">
        {etapa > 1 ? (
          <button onClick={() => ir(etapa - 1)} className="grid h-10 w-10 place-items-center rounded-full bg-nude-100 text-suave" aria-label="Voltar">‹</button>
        ) : <span className="h-10 w-10" />}
        <div className="flex-1">
          <div className="h-1.5 overflow-hidden rounded-full bg-nude-200">
            <div className="h-full rounded-full bg-rose-400 transition-all duration-500" style={{ width: `${(etapa / total) * 100}%` }} />
          </div>
          <p className="mt-1.5 text-xs text-suave">Etapa {etapa} de {total}</p>
        </div>
      </div>

      <h1 className="font-serif text-[2rem] font-semibold leading-tight">{titulo}</h1>
      <p className="mb-6 mt-1 text-suave">{sub}</p>

      {erro && <div className="mb-4"><Aviso tipo="erro">{erro}</Aviso></div>}
      <C key={etapa} aoConcluir={() => ir(etapa + 1)} rotuloBotao={etapa === total ? 'Concluir' : 'Continuar'} />
    </div>
  )
}
