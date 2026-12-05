// Mensagens que não são áudio seguem direto para o buffer
const n = $('Normalizar').first().json;
if (n.tipo === 'audio') return [];
return [{ json: { tipo: n.tipo, texto: n.texto, id: n.msgId } }];
