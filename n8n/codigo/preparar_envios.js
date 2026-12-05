// Transforma a resposta do agente em mensagens para a cliente e avisos para a profissional
const n = $('Normalizar').first().json;
const cfg = $('Config pronta').first().json;
const mp = $('Montar prompt').first().json;
const ag = $input.first()?.json ?? {};

const parse = (o) => {
  if (o && typeof o === 'object') return o;
  try { return JSON.parse(String(o ?? '')); } catch { return {}; }
};
const passos = (ag.intermediateSteps ?? []).map((p) => ({
  tool: p.action?.tool,
  input: parse(p.action?.toolInput),
  res: parse(p.observation),
}));

const reais = (v) => 'R$ ' + Number(v).toFixed(2).replace('.', ',').replace(',00', '');
const telBonito = (t) => {
  const d = String(t ?? '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
  return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
    : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : String(t ?? '');
};

const itens = [];
const paraCliente = (url, body) => itens.push({ json: { canal: 'cliente', url, body } });

// 1. Balões de texto
let texto = String(ag.output ?? '').trim();
texto = texto.replace(/\s*\(?\s*(?:id\s*:?\s*)?\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b\s*\)?/gi, '').replace(/\*\*/g, '*')
  .replace(/\[(?:chama|chamou|usa|usou)[^\]]*\]\s*/gi, '').trim(); // tira a anotação do exemplo, se o modelo copiar
let baloes = texto.split(/\n\s*\n/).map((s) => s.trim()).filter(Boolean);
if (baloes.length > 3) baloes = [...baloes.slice(0, 2), baloes.slice(2).join('\n\n')];
// "Digitando…" do mesmo tamanho em todos os balões: o envio sai a cada 1,2 s sem esperar o anterior,
// e um balão curto com espera menor passava na frente do longo (chegavam fora de ordem).
for (const b of baloes) {
  paraCliente(`${n.evolution}/message/sendText/${n.instance}`,
    { number: n.numero, text: b, delay: 1500 });
}

// 2. Fotos de trabalhos (no máximo 4). A legenda é o nome do serviço: a cliente sabe de qual é cada foto
//    e, quando responde em cima dela ("esse"), a citação traz a legenda e a Bela sabe qual ela escolheu.
const fotos = [];
for (const p of passos.filter((p) => p.tool === 'enviar_fotos')) {
  const s = (cfg.servicos ?? []).find((s) => s.id === p.input.servico_id);
  for (const url of s?.fotos ?? []) if (!fotos.some((f) => f.url === url)) fotos.push({ url, nome: s.nome });
}
for (const f of fotos.slice(0, 4)) {
  paraCliente(`${n.evolution}/message/sendMedia/${n.instance}`,
    { number: n.numero, mediatype: 'image', mimetype: 'image/jpeg', media: f.url, fileName: 'trabalho.jpg',
      caption: String(f.nome ?? ''), delay: 600 });
}

// 3. Avisos para a profissional: pelo WhatsApp do próprio studio, na conversa dela com ela mesma ("Você").
//    O número é o dono da instância (vem da Evolution); o cadastrado no studio é a reserva.
const destino = String(n.dono || cfg.studio.telefone_whatsapp || '').replace(/\D/g, '');
const MARCA = '\u2063'; // invisível: impede que a entrada leia o aviso como pedido dela
const nomeCli = passos.find((p) => p.res?.agendamento?.cliente?.nome)?.res.agendamento.cliente.nome || n.pushName || 'Cliente';
const quem = `${nomeCli} · ${telBonito(n.telefone)}`;
const avisos = [];
const servs = (a) => (a.servicos ?? []).map((s) => s.nome).join(' + ');

for (const p of passos) {
  const a = p.res?.agendamento;
  if (p.tool === 'agendar' && p.res?.ok && a) {
    avisos.push(`📅 *Novo horário pela Bela*\n${quem}\n${servs(a)}\n${a.quando} · ${reais(a.valor_total)}` +
      (a.sinal_pendente ? `\n⏳ Aguardando sinal de ${reais(a.sinal_valor)}` : ''));
  } else if (p.tool === 'remarcar' && p.res?.ok && a) {
    avisos.push(`🔁 *Remarcado pela cliente*\n${quem}\n${servs(a)}\nNovo horário: ${a.quando}`);
  } else if (p.tool === 'cancelar' && p.res?.ok && a) {
    avisos.push(`❌ *Cancelado pela cliente*\n${quem}\n${servs(a)}\n${a.quando}` +
      (p.input.motivo ? `\nMotivo: ${p.input.motivo}` : ''));
  } else if (p.tool === 'entrar_lista_espera' && p.res?.ok) {
    avisos.push(`📝 *Lista de espera*\n${quem}\n${p.input.dia ?? ''} · turno ${p.input.turno ?? 'qualquer'}`);
  } else if (p.tool === 'chamar_profissional') {
    avisos.push(`🙋 *A Bela precisa de você*\n${quem}\nMotivo: ${p.input.motivo ?? 'outro'}\n${p.input.resumo ?? ''}\n` +
      `Responda direto no seu WhatsApp: a Bela fica 12 h sem falar com ela quando você responde.`);
  }
}

let sinal = null;
let sinalProblema = null;
try {
  const ns = $('Nota do sinal').first().json;
  sinal = ns.sinal;
  sinalProblema = ns.sinalProblema;
} catch { /* não teve comprovante nesta mensagem */ }
if (sinal) {
  avisos.push(`💸 *Sinal recebido*\n${quem}\n${reais(sinal.valor)} · horário ${sinal.quando}` +
    (sinal.recebedorDiferente ? `\n⚠️ No comprovante o recebedor é "${sinal.recebedor}". Confira.` : '\nComprovante salvo no painel.'));
} else if (sinalProblema) {
  avisos.push(`⚠️ *Comprovante para conferir*\n${quem}\nNão consegui registrar o sinal (${sinalProblema}). Veja a conversa.`);
}

if (!texto) {
  avisos.push(`⚠️ *A Bela não conseguiu responder*\n${quem}\nResponda você, por favor.` +
    (ag.error ? `\nErro: ${String(ag.error.message ?? ag.error).slice(0, 200)}` : ''));
}

if (destino) {
  for (const t of avisos) {
    itens.push({ json: { canal: 'profissional', url: `${n.evolution}/message/sendText/${n.instance}`,
      body: { number: destino, text: t + MARCA, delay: 500 } } });
  }
}

return itens;
