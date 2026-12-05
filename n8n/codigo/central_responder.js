// Resposta para a profissional (na conversa "Você" dela) e, se ela pediu, aviso para uma cliente.
// Tudo sai pela instância do studio. A marca invisível impede a entrada de ler a resposta como pedido dela.
const MARCA = '\u2063';
const n = $('Normalizar central').first().json;
const ag = $input.first()?.json ?? {};

const parse = (o) => {
  if (o && typeof o === 'object') return o;
  try { return JSON.parse(String(o ?? '')); } catch { return {}; }
};
const passos = (ag.intermediateSteps ?? []).map((p) => ({ tool: p.action?.tool, input: parse(p.action?.toolInput) }));

const itens = [];
let texto = String(ag.output ?? '').trim()
  .replace(/\s*\(?\s*(?:id\s*:?\s*)?\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b\s*\)?/gi, '')
  .replace(/\*\*/g, '*').trim();
if (!texto) {
  texto = 'Tive um problema para fazer isso agora 😕 Tenta de novo em um minutinho ou faz pelo painel.';
}
for (const b of texto.split(/\n\s*\n/).map((s) => s.trim()).filter(Boolean).slice(0, 4)) {
  itens.push({ json: { canal: 'profissional', url: `${n.evolution}/message/sendText/${n.instance}`,
    body: { number: n.numero, text: b + MARCA, delay: Math.min(3000, 500 + b.length * 15) } } });
}

// Avisos para clientes: no máximo 1 por mensagem da profissional, só pelo WhatsApp do próprio studio
const aviso = passos.find((p) => p.tool === 'avisar_cliente' && p.input.telefone && p.input.texto);
if (aviso) {
  let tel = String(aviso.input.telefone).replace(/\D/g, '');
  if (tel.length === 10 || tel.length === 11) tel = '55' + tel;
  if (tel.length >= 12 && tel.length <= 13) {
    itens.push({ json: { canal: 'cliente', url: `${n.evolution}/message/sendText/${n.instance}`,
      body: { number: tel, text: String(aviso.input.texto).slice(0, 700), delay: 1500 } } });
  }
}
return itens;
