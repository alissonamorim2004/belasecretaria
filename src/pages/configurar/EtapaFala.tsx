import { useState } from 'react'
import { AreaTexto, Aviso, Botao, Campo, Interruptor } from '../../components/ui'
import { primeiroNome } from '../../lib/util'
import { useStudioPronto } from '../../state/studio'
import type { EtapaProps } from './etapas'

export default function EtapaFala({ aoConcluir, rotuloBotao }: EtapaProps) {
  const { studio, atualizar } = useStudioPronto()
  const [f, setF] = useState({
    apresentacao: studio.apresentacao,
    usa_emoji: studio.usa_emoji,
    chama_de_amor: studio.chama_de_amor,
    jeito_de_falar: studio.jeito_de_falar ?? '',
  })
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const nome = primeiroNome(studio.nome_profissional) || 'você'

  async function salvar() {
    setSalvando(true)
    setErro(null)
    try {
      await atualizar({ ...f, jeito_de_falar: f.jeito_de_falar.trim() || null })
      aoConcluir()
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setSalvando(false)
    }
  }

  const opcoes = [
    { id: 'bela' as const, titulo: 'Como Bela', ex: `"Oi! Aqui é a Bela, secretária da ${nome} 😊"` },
    { id: 'tom_dela' as const, titulo: `Como ${nome}`, ex: '"Oi, flor! Tudo bem? 😊" (se perguntarem, ela diz que é uma assistente)' },
  ]

  const exemplo = [
    f.apresentacao === 'bela' ? `Oi${f.chama_de_amor ? ', amor' : ''}! Aqui é a Bela, da ${nome}.` : `Oi${f.chama_de_amor ? ', amor' : ''}!`,
    'O alongamento em gel sai por R$ 150 e leva umas 2h.',
    `Quer que eu veja um horário pra você?${f.usa_emoji ? ' 💅' : ''}`,
  ].join(' ')

  return (
    <div className="space-y-5">
      <div>
        <p className="mb-2 text-sm font-medium">A Bela se apresenta como Bela ou responde como você?</p>
        <div className="grid gap-3">
          {opcoes.map((o) => (
            <button key={o.id} type="button" onClick={() => setF({ ...f, apresentacao: o.id })}
              className={`rounded-3xl border p-4 text-left transition ${f.apresentacao === o.id ? 'border-rose-400 bg-rose-50' : 'border-linha bg-superficie'}`}>
              <span className="block font-medium">{o.titulo}</span>
              <span className="mt-1 block text-sm text-suave">{o.ex}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-3xl border border-linha bg-superficie px-4 py-2">
        <Interruptor ligado={f.usa_emoji} onChange={(v) => setF({ ...f, usa_emoji: v })} rotulo="Usar emojis" />
        <Interruptor ligado={f.chama_de_amor} onChange={(v) => setF({ ...f, chama_de_amor: v })} rotulo={'Chamar a cliente de "amor"'} />
      </div>

      <Campo rotulo={'Escreva como você responderia: "Oi, quanto é o alongamento?"'}
        dica="Pode colar frases que você usa. A Bela copia o seu jeito.">
        <AreaTexto rows={4} value={f.jeito_de_falar} placeholder="Oiee, tudo bem? O alongamento em gel fica R$ 150, dura umas 3 semanas..."
          onChange={(e) => setF({ ...f, jeito_de_falar: e.target.value })} />
      </Campo>

      <div>
        <p className="mb-2 text-xs font-medium uppercase tracking-wider text-suave">Mais ou menos assim</p>
        <div className="max-w-[85%] rounded-2xl rounded-tl-sm bg-[#e7f6dd] px-3.5 py-2.5 text-[15px] shadow-sm">{exemplo}</div>
      </div>

      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      <Botao onClick={salvar} carregando={salvando} className="w-full">{rotuloBotao}</Botao>
    </div>
  )
}
