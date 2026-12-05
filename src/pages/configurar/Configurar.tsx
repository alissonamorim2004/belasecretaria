import { useEffect, useState, type ReactElement } from 'react'
import { useNavigate } from 'react-router-dom'
import { IconeSeta } from '../../components/icones'
import { Aviso, MarcaBela } from '../../components/ui'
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
    <div className="safe-top mx-auto min-h-full max-w-xl px-5 pb-16 [--topo:1.25rem] md:[--topo:2.5rem]">
      <div className="mb-8 flex items-center gap-3">
        {etapa > 1 ? (
          <button onClick={() => ir(etapa - 1)} className="papel grid h-11 w-11 shrink-0 place-items-center rounded-full text-suave ring-1 ring-linha" aria-label="Voltar"><IconeSeta dir="esquerda" /></button>
        ) : <MarcaBela tamanho={44} />}
        <div className="flex flex-1 gap-1">
          {ETAPAS.map((_, i) => (
            <span key={i} className={`h-1.5 flex-1 rounded-full transition-all duration-500 ${i < etapa - 1 ? 'bg-rose-400' : i === etapa - 1 ? 'bg-pessego' : 'bg-nude-200'}`} />
          ))}
        </div>
      </div>

      <div key={`titulo-${etapa}`} className="surgir">
        <p className="rotulo-sobre text-rose-400">Etapa {etapa} de {total}</p>
        <h1 className="mt-2 font-serif text-[2.5rem] leading-[1.02] tracking-[-0.02em]">{titulo}</h1>
        <p className="mb-7 mt-2 text-suave">{sub}</p>
      </div>

      {erro && <div className="mb-4"><Aviso tipo="erro">{erro}</Aviso></div>}
      <C key={`etapa-${etapa}`} aoConcluir={() => ir(etapa + 1)} rotuloBotao={etapa === total ? 'Concluir' : 'Continuar'} />
    </div>
  )
}
