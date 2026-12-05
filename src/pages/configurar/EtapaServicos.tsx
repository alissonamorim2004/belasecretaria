import { useEffect, useMemo, useState } from 'react'
import { AreaTexto, Aviso, Botao, Campo, Chip, Entrada, Interruptor, Selecao, TelaCarregando } from '../../components/ui'
import { SUGESTOES, type Sugestao } from '../../lib/sugestoes'
import { supabase } from '../../lib/supabase'
import { duracaoBonita } from '../../lib/tempo'
import { CATEGORIAS, type Categoria, type Servico } from '../../lib/tipos'
import { useStudioPronto } from '../../state/studio'
import type { EtapaProps } from './etapas'

interface Linha {
  key: string
  id?: string
  nome: string
  categoria: Categoria
  descricao: string
  preco: string
  duracao: string
  temManutencao: boolean
  dias: string
  /** key da linha oferecida no retorno; '' = o próprio serviço */
  retornoKey: string
  abrirDescricao: boolean
}

const DURACOES = [15, 20, 30, 40, 45, 60, 75, 90, 105, 120, 135, 150, 180, 210, 240, 300, 360]

let seq = 0
const novaKey = () => `n${++seq}`

function linhaDe(s: Servico): Linha {
  return {
    key: s.id, id: s.id, nome: s.nome, categoria: s.categoria, descricao: s.descricao ?? '',
    preco: String(s.preco), duracao: String(s.duracao_min),
    temManutencao: s.manutencao_dias != null, dias: s.manutencao_dias ? String(s.manutencao_dias) : '21',
    retornoKey: s.servico_manutencao_id && s.servico_manutencao_id !== s.id ? s.servico_manutencao_id : '',
    abrirDescricao: Boolean(s.descricao),
  }
}

export default function EtapaServicos({ aoConcluir, rotuloBotao }: EtapaProps) {
  const { studio } = useStudioPronto()
  const [linhas, setLinhas] = useState<Linha[] | null>(null)
  const [originais, setOriginais] = useState<string[]>([])
  const [categorias, setCategorias] = useState<Categoria[]>([])
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  useEffect(() => {
    supabase.from('servicos').select('*').eq('studio_id', studio.id).eq('ativo', true).order('ordem')
      .then(({ data, error }) => {
        if (error) return setErro(error.message)
        const ls = (data as Servico[]).map(linhaDe)
        setLinhas(ls)
        setOriginais(ls.map((l) => l.id!))
        setCategorias([...new Set(ls.map((l) => l.categoria))])
      })
  }, [studio.id])

  const nomes = useMemo(() => new Set((linhas ?? []).map((l) => l.nome.trim().toLowerCase())), [linhas])

  if (!linhas) return erro ? <Aviso tipo="erro">{erro}</Aviso> : <TelaCarregando />

  const muda = (key: string, campos: Partial<Linha>) =>
    setLinhas((ls) => ls!.map((l) => (l.key === key ? { ...l, ...campos } : l)))

  function adicionarSugestao(s: Sugestao) {
    setLinhas((ls) => {
      const lista = [...ls!]
      const key = novaKey()
      const ret = s.retorno && s.retorno !== s.nome
        ? lista.find((l) => l.nome.toLowerCase() === s.retorno!.toLowerCase())?.key ?? ''
        : ''
      lista.push({
        key, nome: s.nome, categoria: s.categoria, descricao: '', preco: '', duracao: '',
        temManutencao: Boolean(s.manutencao), dias: String(s.dias ?? 21), retornoKey: ret, abrirDescricao: false,
      })
      // quem tinha este serviço como retorno sugerido passa a apontar para ele
      return lista.map((l) => {
        const sug = SUGESTOES[l.categoria].find((x) => x.nome === l.nome)
        return !l.retornoKey && sug?.retorno === s.nome && l.key !== key ? { ...l, retornoKey: key } : l
      })
    })
  }

  function novoServico(cat: Categoria) {
    setLinhas((ls) => [...ls!, {
      key: novaKey(), nome: '', categoria: cat, descricao: '', preco: '', duracao: '',
      temManutencao: false, dias: '21', retornoKey: '', abrirDescricao: false,
    }])
  }

  function remover(key: string) {
    setLinhas((ls) => ls!.filter((l) => l.key !== key).map((l) => (l.retornoKey === key ? { ...l, retornoKey: '' } : l)))
  }

  function alternarCategoria(c: Categoria) {
    setCategorias((cs) => (cs.includes(c) ? cs.filter((x) => x !== c) : [...cs, c]))
  }

  async function salvar() {
    setErro(null)
    const ls = linhas!
    if (!ls.length) return setErro('Cadastre pelo menos um serviço.')
    for (const l of ls) {
      if (!l.nome.trim()) return setErro('Todo serviço precisa de um nome.')
      if (l.preco === '' || Number.isNaN(Number(l.preco.replace(',', '.')))) return setErro(`Preencha o preço de "${l.nome}".`)
      if (!l.duracao) return setErro(`Escolha a duração de "${l.nome}".`)
      if (l.temManutencao && !(Number(l.dias) > 0)) return setErro(`Informe em quantos dias é a manutenção de "${l.nome}".`)
    }
    setSalvando(true)
    try {
      const base = (l: Linha, ordem: number) => ({
        studio_id: studio.id,
        nome: l.nome.trim(),
        categoria: l.categoria,
        descricao: l.descricao.trim() || null,
        preco: Number(l.preco.replace(',', '.')),
        duracao_min: Number(l.duracao),
        manutencao_dias: l.temManutencao ? Number(l.dias) : null,
        ativo: true,
        ordem,
      })

      // 1) cria os novos
      const ids = new Map<string, string>()
      ls.forEach((l) => l.id && ids.set(l.key, l.id))
      const novos = ls.map((l, i) => ({ l, i })).filter(({ l }) => !l.id)
      if (novos.length) {
        const { data, error } = await supabase.from('servicos')
          .insert(novos.map(({ l, i }) => base(l, i))).select('id')
        if (error) throw error
        novos.forEach(({ l }, n) => ids.set(l.key, (data as { id: string }[])[n].id))
      }

      // 2) grava todos com o serviço de retorno resolvido
      const todos = ls.map((l, i) => {
        const id = ids.get(l.key)!
        const retorno = l.temManutencao ? (l.retornoKey ? ids.get(l.retornoKey) ?? id : id) : null
        return { id, ...base(l, i), servico_manutencao_id: retorno }
      })
      const { error: e2 } = await supabase.from('servicos').upsert(todos)
      if (e2) throw e2

      // 3) removidos: apaga; se já tem histórico, só desativa
      const ficaram = new Set(ls.map((l) => l.id).filter(Boolean))
      for (const id of originais.filter((o) => !ficaram.has(o))) {
        const { error } = await supabase.from('servicos').delete().eq('id', id)
        if (error) {
          await supabase.from('servicos').update({ servico_manutencao_id: null }).eq('servico_manutencao_id', id)
          const { error: e3 } = await supabase.from('servicos').update({ ativo: false }).eq('id', id)
          if (e3) throw e3
        }
      }

      setLinhas(ls.map((l) => ({ ...l, id: ids.get(l.key), key: ids.get(l.key)!,
        retornoKey: l.retornoKey ? ids.get(l.retornoKey) ?? '' : '' })))
      setOriginais([...ids.values()])
      aoConcluir()
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setSalvando(false)
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="mb-2 text-sm font-medium">O que você faz?</p>
        <div className="flex flex-wrap gap-2">
          {CATEGORIAS.map((c) => (
            <Chip key={c.id} ativo={categorias.includes(c.id)} onClick={() => alternarCategoria(c.id)}>{c.nome}</Chip>
          ))}
        </div>
      </div>

      {CATEGORIAS.filter((c) => categorias.includes(c.id)).map((c) => {
        const daCategoria = linhas.filter((l) => l.categoria === c.id)
        const sugestoes = SUGESTOES[c.id].filter((s) => !nomes.has(s.nome.toLowerCase()))
        return (
          <section key={c.id} className="space-y-3">
            <h3 className="font-serif text-xl font-semibold">{c.nome}</h3>
            {sugestoes.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {sugestoes.map((s) => (
                  <Chip key={s.nome} onClick={() => adicionarSugestao(s)}>+ {s.nome}</Chip>
                ))}
              </div>
            )}
            {daCategoria.map((l) => (
              <div key={l.key} className="space-y-3 rounded-3xl border border-linha bg-superficie p-4">
                <div className="flex items-start gap-2">
                  <Entrada value={l.nome} placeholder="Nome do serviço" className="font-medium"
                    onChange={(e) => muda(l.key, { nome: e.target.value })} />
                  <button type="button" onClick={() => remover(l.key)} aria-label="Remover"
                    className="grid h-12 w-12 shrink-0 place-items-center rounded-xl text-suave active:bg-nude-100">✕</button>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Campo rotulo="Preço (R$)">
                    <Entrada inputMode="decimal" value={l.preco} placeholder="0,00"
                      onChange={(e) => muda(l.key, { preco: e.target.value.replace(/[^\d,.]/g, '') })} />
                  </Campo>
                  <Campo rotulo="Duração">
                    <Selecao value={l.duracao} onChange={(e) => muda(l.key, { duracao: e.target.value })}>
                      <option value="">Escolha</option>
                      {DURACOES.map((d) => <option key={d} value={d}>{duracaoBonita(d)}</option>)}
                    </Selecao>
                  </Campo>
                </div>
                {l.abrirDescricao ? (
                  <Campo rotulo="Descrição" dica="O que é, quanto tempo dura o efeito, cuidados. A Bela usa para tirar dúvidas.">
                    <AreaTexto value={l.descricao} onChange={(e) => muda(l.key, { descricao: e.target.value })} />
                  </Campo>
                ) : (
                  <button type="button" className="text-sm text-rose-600" onClick={() => muda(l.key, { abrirDescricao: true })}>
                    + Descrição (opcional)
                  </button>
                )}
                <Interruptor ligado={l.temManutencao} onChange={(v) => muda(l.key, { temManutencao: v })}
                  rotulo="Tem manutenção" descricao="A Bela lembra a cliente quando chegar a hora." />
                {l.temManutencao && (
                  <div className="grid grid-cols-[7rem_1fr] gap-3">
                    <Campo rotulo="Em quantos dias">
                      <Entrada inputMode="numeric" value={l.dias}
                        onChange={(e) => muda(l.key, { dias: e.target.value.replace(/\D/g, '') })} />
                    </Campo>
                    <Campo rotulo="Oferecer no retorno">
                      <Selecao value={l.retornoKey} onChange={(e) => muda(l.key, { retornoKey: e.target.value })}>
                        <option value="">O mesmo serviço</option>
                        {linhas.filter((o) => o.key !== l.key && o.nome.trim()).map((o) => (
                          <option key={o.key} value={o.key}>{o.nome}</option>
                        ))}
                      </Selecao>
                    </Campo>
                  </div>
                )}
              </div>
            ))}
            <Botao type="button" variante="fantasma" onClick={() => novoServico(c.id)}>+ Criar outro serviço</Botao>
          </section>
        )
      })}

      {categorias.length === 0 && <Aviso>Escolha acima o que você faz para ver as sugestões.</Aviso>}
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      <Botao onClick={salvar} carregando={salvando} className="w-full">{rotuloBotao}</Botao>
    </div>
  )
}
