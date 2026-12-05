import { useState, type FormEvent } from 'react'
import { Aviso, Botao, Campo, Entrada } from '../../components/ui'
import { useStudioPronto } from '../../state/studio'
import type { EtapaProps } from './etapas'

export default function EtapaStudio({ aoConcluir, rotuloBotao }: EtapaProps) {
  const { studio, atualizar } = useStudioPronto()
  const [f, setF] = useState({
    nome_studio: studio.nome_studio,
    nome_profissional: studio.nome_profissional,
    endereco: studio.endereco ?? '',
    referencia: studio.referencia ?? '',
  })
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  async function salvar(e: FormEvent) {
    e.preventDefault()
    setSalvando(true)
    setErro(null)
    try {
      await atualizar({
        nome_studio: f.nome_studio.trim(),
        nome_profissional: f.nome_profissional.trim(),
        endereco: f.endereco.trim() || null,
        referencia: f.referencia.trim() || null,
      })
      aoConcluir()
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setSalvando(false)
    }
  }

  return (
    <form onSubmit={salvar} className="space-y-4">
      <Campo rotulo="Nome do studio">
        <Entrada required value={f.nome_studio} placeholder="Ex.: Studio Ana Lash"
          onChange={(e) => setF({ ...f, nome_studio: e.target.value })} />
      </Campo>
      <Campo rotulo="Seu nome" dica="É assim que a Bela vai falar de você para as clientes.">
        <Entrada required value={f.nome_profissional} placeholder="Ex.: Ana"
          onChange={(e) => setF({ ...f, nome_profissional: e.target.value })} />
      </Campo>
      <Campo rotulo="Endereço">
        <Entrada value={f.endereco} placeholder="Rua, número, bairro"
          onChange={(e) => setF({ ...f, endereco: e.target.value })} />
      </Campo>
      <Campo rotulo="Ponto de referência">
        <Entrada value={f.referencia} placeholder="Ex.: ao lado da farmácia, portão branco"
          onChange={(e) => setF({ ...f, referencia: e.target.value })} />
      </Campo>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      <Botao type="submit" carregando={salvando} className="w-full">{rotuloBotao}</Botao>
    </form>
  )
}
