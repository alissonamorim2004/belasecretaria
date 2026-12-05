import { useState } from 'react'
import { Aviso, Botao } from '../../components/ui'
import { rpc } from '../../lib/supabase'
import { dataCurta } from '../../lib/tempo'
import { ehIOS } from '../../lib/util'
import { useStudioPronto } from '../../state/studio'
import type { EtapaProps } from './etapas'

/** Etapa 7. A conexão com a Evolution entra na Fase 2. */
export function EtapaWhatsapp({ aoConcluir, rotuloBotao }: EtapaProps) {
  const { studio } = useStudioPronto()
  return (
    <div className="space-y-4">
      {studio.evolution_status === 'conectado' ? (
        <Aviso tipo="ok">WhatsApp conectado{studio.telefone_whatsapp ? `: ${studio.telefone_whatsapp}` : ''}.</Aviso>
      ) : (
        <Aviso>
          A conexão com o seu WhatsApp (código de pareamento no celular, QR code no computador) chega na próxima
          atualização. Você pode seguir e conectar depois em <b>Ajustes → WhatsApp</b>.
        </Aviso>
      )}
      <Botao onClick={aoConcluir} className="w-full">{rotuloBotao}</Botao>
    </div>
  )
}

/** Etapa 8. O chat de teste (bela-testar) entra na Fase 2; ativar já funciona. */
export function EtapaTestar({ aoConcluir }: EtapaProps) {
  const { studio, recarregar } = useStudioPronto()
  const [ativando, setAtivando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const ativa = studio.status !== 'configurando'

  async function ativar() {
    setAtivando(true)
    setErro(null)
    try {
      await rpc('bela_ativar', { p_studio: studio.id })
      await recarregar()
      aoConcluir()
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setAtivando(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-3xl border border-linha bg-[#efe7dd]">
        <div className="flex items-center gap-3 bg-vinho px-4 py-3 text-[#fbeee8]">
          <img src="/bela/avatar.webp" alt="" width={40} height={40} className="h-10 w-10 rounded-full object-cover ring-2 ring-white/20" />
          <div className="leading-tight">
            <p className="font-semibold">Bela</p>
            <p className="text-xs text-[#fbeee8]/65">secretária do {studio.nome_studio || 'seu studio'}</p>
          </div>
        </div>
        <div className="p-4">
        <div className="max-w-[85%] rounded-2xl rounded-tl-sm bg-white px-3.5 py-2.5 text-[15px] shadow-sm">
          Oi! Quanto é o alongamento? 💅
        </div>
        <p className="mt-4 text-center text-sm text-suave">
          Em breve você vai poder conversar aqui com a Bela como se fosse uma cliente.
        </p>
        </div>
      </div>
      {ativa ? (
        <>
          <Aviso tipo="ok">A Bela está ativada{studio.trial_ate ? `, em teste até ${dataCurta(studio.trial_ate)}` : ''}.</Aviso>
          <Botao onClick={aoConcluir} className="w-full">Continuar</Botao>
        </>
      ) : (
        <>
          {erro && <Aviso tipo="erro">{erro}</Aviso>}
          <Botao onClick={ativar} carregando={ativando} className="w-full">Ativar a Bela</Botao>
          <Botao variante="fantasma" onClick={aoConcluir} className="w-full">Ativar depois</Botao>
        </>
      )}
    </div>
  )
}

/** Etapa 9 */
export function EtapaInstalar({ aoConcluir, rotuloBotao }: EtapaProps) {
  const ios = ehIOS()
  return (
    <div className="space-y-4">
      <p className="text-suave">Deixe a Bela na tela do seu celular, como um aplicativo.</p>
      <div className={`rounded-3xl border bg-superficie p-4 ${ios ? 'border-rose-300' : 'border-linha'}`}>
        <h3 className="mb-2 font-medium">iPhone</h3>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-suave">
          <li>Abra este site no <b>Safari</b>.</li>
          <li>Toque em <b>Compartilhar</b> (o quadrado com a seta para cima).</li>
          <li>Escolha <b>Adicionar à Tela de Início</b>.</li>
        </ol>
      </div>
      <div className={`rounded-3xl border bg-superficie p-4 ${!ios ? 'border-rose-300' : 'border-linha'}`}>
        <h3 className="mb-2 font-medium">Android</h3>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-suave">
          <li>Abra este site no <b>Chrome</b>.</li>
          <li>Toque em <b>Instalar</b> no aviso que aparece (ou no menu ⋮ → <b>Instalar app</b>).</li>
        </ol>
      </div>
      <Botao onClick={aoConcluir} className="w-full">{rotuloBotao}</Botao>
    </div>
  )
}
