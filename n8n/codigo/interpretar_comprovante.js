// Resposta do modelo de visão + o arquivo, para salvar se for comprovante
let r = {};
try {
  r = JSON.parse($input.first()?.json?.choices?.[0]?.message?.content ?? '{}');
} catch {
  r = {};
}
const img = $('Baixar imagem').first().json;
const n = $('Normalizar').first().json;
const cfg = $('Config pronta').first().json;
const valor = Number(String(r.valor ?? '').replace(',', '.'));

return [{
  json: {
    eh_comprovante: r.eh_comprovante === true && Boolean(img.base64),
    valor: Number.isFinite(valor) && valor > 0 ? Math.round(valor * 100) / 100 : null,
    recebedor: r.recebedor ?? null,
    data: r.data ?? null,
    descricao: r.descricao ?? '',
    base64: img.base64 ?? '',
    mimetype: img.mimetype || 'image/jpeg',
    caminho: `${cfg.studio.id}/${n.telefone || 'sem-numero'}/${Date.now()}.jpg`,
  },
}];
