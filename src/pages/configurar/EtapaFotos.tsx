import { useCallback, useEffect, useState } from 'react'
import { Aviso, Botao, Spinner, TelaCarregando } from '../../components/ui'
import { comprimirImagem } from '../../lib/imagem'
import { fotoUrl, supabase } from '../../lib/supabase'
import type { Foto, Servico } from '../../lib/tipos'
import { useStudioPronto } from '../../state/studio'
import type { EtapaProps } from './etapas'

const MAX_FOTOS = 3

export default function EtapaFotos({ aoConcluir, rotuloBotao }: EtapaProps) {
  const { studio } = useStudioPronto()
  const [servicos, setServicos] = useState<Servico[] | null>(null)
  const [fotos, setFotos] = useState<Foto[]>([])
  const [enviando, setEnviando] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  const carregar = useCallback(async () => {
    const [s, f] = await Promise.all([
      supabase.from('servicos').select('*').eq('studio_id', studio.id).eq('ativo', true).order('ordem'),
      supabase.from('servico_fotos').select('*').eq('studio_id', studio.id).order('ordem'),
    ])
    if (s.error || f.error) return setErro((s.error ?? f.error)!.message)
    setServicos(s.data as Servico[])
    setFotos(f.data as Foto[])
  }, [studio.id])

  useEffect(() => { void carregar() }, [carregar])

  async function enviar(servico: Servico, arquivos: FileList | null) {
    if (!arquivos?.length) return
    setErro(null)
    setEnviando(servico.id)
    try {
      const atuais = fotos.filter((f) => f.servico_id === servico.id).length
      const lista = Array.from(arquivos).slice(0, Math.max(0, MAX_FOTOS - atuais))
      for (const [n, arq] of lista.entries()) {
        const { blob, ext } = await comprimirImagem(arq)
        const path = `${studio.id}/${servico.id}/${crypto.randomUUID()}.${ext}`
        const up = await supabase.storage.from('bela-fotos').upload(path, blob, {
          contentType: blob.type, cacheControl: '31536000',
        })
        if (up.error) throw up.error
        const { error } = await supabase.from('servico_fotos').insert({
          studio_id: studio.id, servico_id: servico.id, storage_path: path, ordem: atuais + n,
        })
        if (error) throw error
      }
      await carregar()
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setEnviando(null)
    }
  }

  async function apagar(f: Foto) {
    setFotos((fs) => fs.filter((x) => x.id !== f.id))
    await supabase.from('servico_fotos').delete().eq('id', f.id)
    await supabase.storage.from('bela-fotos').remove([f.storage_path])
  }

  if (!servicos) return erro ? <Aviso tipo="erro">{erro}</Aviso> : <TelaCarregando />

  return (
    <div className="space-y-4">
      <Aviso>Escolha 2 ou 3 fotos dos seus trabalhos para cada serviço. A Bela manda quando a cliente pedir.</Aviso>
      {servicos.length === 0 && <Aviso tipo="erro">Cadastre seus serviços antes.</Aviso>}
      {servicos.map((s) => {
        const doServico = fotos.filter((f) => f.servico_id === s.id)
        return (
          <div key={s.id} className="rounded-3xl border border-linha bg-superficie p-4">
            <div className="mb-3 flex items-center justify-between">
              <span className="font-medium">{s.nome}</span>
              <span className="text-xs text-suave">{doServico.length}/{MAX_FOTOS}</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {doServico.map((f) => (
                <div key={f.id} className="relative aspect-square overflow-hidden rounded-2xl bg-nude-100">
                  <img src={fotoUrl(f.storage_path)} alt="" className="h-full w-full object-cover" loading="lazy" />
                  <button onClick={() => apagar(f)} aria-label="Apagar foto"
                    className="absolute right-1.5 top-1.5 grid h-7 w-7 place-items-center rounded-full bg-black/45 text-xs text-white">✕</button>
                </div>
              ))}
              {doServico.length < MAX_FOTOS && (
                <label className="grid aspect-square cursor-pointer place-items-center rounded-2xl border-2 border-dashed border-rose-200 text-rose-500 active:bg-rose-50">
                  {enviando === s.id ? <Spinner /> : <span className="text-center text-sm">+<br />Foto</span>}
                  <input type="file" accept="image/*" multiple className="hidden" disabled={enviando !== null}
                    onChange={(e) => { void enviar(s, e.target.files); e.target.value = '' }} />
                </label>
              )}
            </div>
          </div>
        )
      })}
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      <Botao onClick={aoConcluir} className="w-full" disabled={enviando !== null}>{rotuloBotao}</Botao>
    </div>
  )
}
