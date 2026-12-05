const n = $('Normalizar').first().json;
const t = String($input.first()?.json?.text ?? '').trim();
return [{
  json: {
    tipo: 'audio',
    texto: t ? `[áudio] ${t}` : '[a cliente mandou um áudio que não deu para ouvir; peça com carinho para escrever]',
    id: n.msgId,
  },
}];
