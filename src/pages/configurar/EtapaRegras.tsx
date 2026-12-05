import { useState } from 'react'
import { Aviso, Botao, Cadeado, Campo, Entrada, Interruptor, Selecao } from '../../components/ui'
import type { Studio } from '../../lib/tipos'
import { useStudioPronto } from '../../state/studio'
import type { EtapaProps } from './etapas'

const PIX: { id: NonNullable<Studio['pix_tipo']>; nome: string }[] = [
  { id: 'cpf', nome: 'CPF' }, { id: 'cnpj', nome: 'CNPJ' }, { id: 'telefone', nome: 'Telefone' },
  { id: 'email', nome: 'E-mail' }, { id: 'aleatoria', nome: 'Chave aleatória' },
]

export default function EtapaRegras({ aoConcluir, rotuloBotao }: EtapaProps) {
  const { studio, atualizar } = useStudioPronto()
  const podeSinal = studio.recursos.sinal
  const [f, setF] = useState({
    tolerancia_atraso_min: String(studio.tolerancia_atraso_min),
    antecedencia_remarcar_h: String(studio.antecedencia_remarcar_h),
    antecedencia_min_h: String(studio.antecedencia_min_h),
    janela_agenda_dias: String(studio.janela_agenda_dias),
    sinal_ativo: studio.sinal_ativo,
    sinal_valor: studio.sinal_valor != null ? String(studio.sinal_valor).replace('.', ',') : '',
    pix_tipo: studio.pix_tipo ?? 'cpf',
    pix_chave: studio.pix_chave ?? '',
    pix_nome: studio.pix_nome ?? studio.nome_profissional,
  })
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  async function salvar() {
    setErro(null)
    const valor = Number(f.sinal_valor.replace(',', '.'))
    if (podeSinal && f.sinal_ativo) {
      if (!(valor > 0)) return setErro('Informe o valor do sinal.')
      if (!f.pix_chave.trim()) return setErro('Informe a chave Pix.')
      if (!f.pix_nome.trim()) return setErro('Informe o nome de quem recebe o Pix.')
    }
    setSalvando(true)
    try {
      await atualizar({
        tolerancia_atraso_min: Number(f.tolerancia_atraso_min),
        antecedencia_remarcar_h: Number(f.antecedencia_remarcar_h),
        antecedencia_min_h: Number(f.antecedencia_min_h),
        janela_agenda_dias: Number(f.janela_agenda_dias),
        ...(podeSinal ? {
          sinal_ativo: f.sinal_ativo,
          sinal_valor: f.sinal_ativo ? valor : studio.sinal_valor,
          pix_tipo: f.pix_tipo,
          pix_chave: f.pix_chave.trim() || null,
          pix_nome: f.pix_nome.trim() || null,
        } : {}),
      })
      aoConcluir()
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setSalvando(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <Campo rotulo="Atraso tolerado">
          <Selecao value={f.tolerancia_atraso_min} onChange={(e) => setF({ ...f, tolerancia_atraso_min: e.target.value })}>
            {[0, 5, 10, 15, 20, 30].map((m) => <option key={m} value={m}>{m ? `${m} min` : 'Nenhum'}</option>)}
          </Selecao>
        </Campo>
        <Campo rotulo="Prazo para remarcar">
          <Selecao value={f.antecedencia_remarcar_h} onChange={(e) => setF({ ...f, antecedencia_remarcar_h: e.target.value })}>
            {[0, 2, 6, 12, 24, 48].map((h) => <option key={h} value={h}>{h ? `${h}h antes` : 'A qualquer hora'}</option>)}
          </Selecao>
        </Campo>
        <Campo rotulo="Marcar com antecedência mínima" dica="A Bela não marca em cima da hora.">
          <Selecao value={f.antecedencia_min_h} onChange={(e) => setF({ ...f, antecedencia_min_h: e.target.value })}>
            {[0, 1, 2, 3, 4, 6, 12, 24].map((h) => <option key={h} value={h}>{h ? `${h}h` : 'Sem mínimo'}</option>)}
          </Selecao>
        </Campo>
        <Campo rotulo="Agenda aberta para" dica="Até quantos dias à frente.">
          <Selecao value={f.janela_agenda_dias} onChange={(e) => setF({ ...f, janela_agenda_dias: e.target.value })}>
            {[7, 14, 21, 30, 45, 60, 90].map((d) => <option key={d} value={d}>{d} dias</option>)}
          </Selecao>
        </Campo>
      </div>

      <div className="rounded-3xl border border-linha bg-superficie p-4">
        <h3 className="mb-1 font-serif text-xl font-semibold">Sinal por Pix</h3>
        <p className="mb-3 text-sm text-suave">A cliente paga um sinal para garantir o horário. Sem comprovante em 2h, o horário é liberado.</p>
        {!podeSinal ? <Cadeado /> : (
          <div className="space-y-3">
            <Interruptor ligado={f.sinal_ativo} onChange={(v) => setF({ ...f, sinal_ativo: v })} rotulo="Cobrar sinal" />
            {f.sinal_ativo && (
              <>
                <Campo rotulo="Valor do sinal (R$)">
                  <Entrada inputMode="decimal" value={f.sinal_valor} placeholder="30,00"
                    onChange={(e) => setF({ ...f, sinal_valor: e.target.value.replace(/[^\d,.]/g, '') })} />
                </Campo>
                <div className="grid grid-cols-[8.5rem_1fr] gap-3">
                  <Campo rotulo="Tipo de chave">
                    <Selecao value={f.pix_tipo} onChange={(e) => setF({ ...f, pix_tipo: e.target.value as typeof f.pix_tipo })}>
                      {PIX.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
                    </Selecao>
                  </Campo>
                  <Campo rotulo="Chave Pix">
                    <Entrada value={f.pix_chave} onChange={(e) => setF({ ...f, pix_chave: e.target.value })} />
                  </Campo>
                </div>
                <Campo rotulo="Nome de quem recebe" dica="A Bela confere esse nome no comprovante.">
                  <Entrada value={f.pix_nome} onChange={(e) => setF({ ...f, pix_nome: e.target.value })} />
                </Campo>
              </>
            )}
          </div>
        )}
      </div>

      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      <Botao onClick={salvar} carregando={salvando} className="w-full">{rotuloBotao}</Botao>
    </div>
  )
}
