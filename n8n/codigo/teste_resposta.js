// Devolve para o painel os balões, as fotos e o que a Bela teria feito (nada foi gravado na agenda)
const cfg = $('Config pronta').first().json;
const ag = $input.first()?.json ?? {};
const parse = (o) => {
  if (o && typeof o === 'object') return o;
  try { return JSON.parse(String(o ?? '')); } catch { return {}; }
};
const passos = (ag.intermediateSteps ?? []).map((p) => ({ tool: p.action?.tool, input: parse(p.action?.toolInput) }));

let texto = String(ag.output ?? '').trim()
  .replace(/\s*\(?\s*(?:id\s*:?\s*)?\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b\s*\)?/gi, '')
  .replace(/\*\*/g, '*')
  .replace(/\[(?:chama|chamou|usa|usou)[^\]]*\]\s*/gi, '').trim(); // tira a anotação do exemplo, se o modelo copiar
let baloes = texto.split(/\n\s*\n/).map((s) => s.trim()).filter(Boolean);
if (baloes.length > 3) baloes = [...baloes.slice(0, 2), baloes.slice(2).join('\n\n')];

const fotos = [];
for (const p of passos.filter((p) => p.tool === 'enviar_fotos')) {
  const s = (cfg.servicos ?? []).find((s) => s.id === p.input.servico_id);
  for (const url of s?.fotos ?? []) if (!fotos.includes(url)) fotos.push(url);
}

const NOMES = {
  agendar: 'marcaria o horário', remarcar: 'remarcaria o horário', cancelar: 'cancelaria o horário',
  confirmar_presenca: 'confirmaria a presença', entrar_lista_espera: 'colocaria na lista de espera',
  responder_oferta_vaga: 'responderia a oferta de vaga', chamar_profissional: 'chamaria você no WhatsApp',
};
const acoes = passos.filter((p) => NOMES[p.tool]).map((p) => ({
  acao: p.tool,
  descricao: `A Bela ${NOMES[p.tool]}` + (p.tool === 'chamar_profissional' && p.input.resumo ? `: ${p.input.resumo}` : ''),
}));

return [{
  json: {
    ok: baloes.length > 0,
    baloes: baloes.length ? baloes : ['(a Bela não conseguiu responder agora: tente de novo)'],
    fotos: fotos.slice(0, 4),
    acoes,
  },
}];
