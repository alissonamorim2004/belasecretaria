// Junta as mensagens que chegaram nos últimos segundos (a cliente costuma mandar em pedaços)
const bruto = $('Ler buffer').first().json.buffer ?? [];
const lista = (Array.isArray(bruto) ? bruto : [bruto]).map((s) => {
  if (typeof s !== 'string') return s ?? {};
  try { return JSON.parse(s); } catch { return { tipo: 'texto', texto: s }; }
});

let imagemId = null;
const linhas = [];
for (const p of lista) {
  if (p.tipo === 'imagem') {
    imagemId = p.id;
    linhas.push(p.texto ? `[foto] ${p.texto}` : '[foto]');
  } else if (p.texto) {
    linhas.push(String(p.texto));
  }
}

const mensagem = linhas.join('\n').trim();
if (!mensagem && !imagemId) return [];
return [{ json: { mensagem, imagemId } }];
