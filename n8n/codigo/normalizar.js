// ===================== CONFIG (edite aqui) =====================
const CONFIG = {
  SUPABASE_URL: 'https://paoaebcxucoqbfhrytip.supabase.co',
  EVOLUTION_URL: 'https://SUA-EVOLUTION.exemplo.com', // sem barra no final
  CENTRAL_INSTANCE: 'bela_central', // instância do número central da Bela (não é atendida aqui)
  CENTRAL_NUMERO: '',               // OBRIGATÓRIO: número do bela_central, só dígitos (55 + DDD + número)
  WEBHOOK_TOKEN: '',                // se preencher, a URL do webhook na Evolution precisa ter ?t=ESTE_TOKEN
  SO_ESTES_NUMEROS: [],             // para testar: a Bela só responde estes números (vazio = responde todo mundo)
  MAX_IDADE_SEG: 300,               // ignora mensagens mais velhas que isso (reenvio após queda)
};
// ===============================================================

// Sem o número central a Bela responderia os avisos que ela mesma manda para a profissional (loop).
if (!/^\d{12,13}$/.test(String(CONFIG.CENTRAL_NUMERO))) {
  throw new Error('Preencha CENTRAL_NUMERO no nó Normalizar (só dígitos: 55 + DDD + número do bela_central).');
}
const semNove = (t) => (String(t).length === 13 ? String(t).slice(0, 4) + String(t).slice(5) : String(t));

const req = $json;
const b = req.body ?? req;
if (CONFIG.WEBHOOK_TOKEN && String(req.query?.t ?? '') !== CONFIG.WEBHOOK_TOKEN) return [];

const evento = String(b.event ?? '').toLowerCase().replace(/_/g, '.');
if (evento !== 'messages.upsert') return [];

const d = Array.isArray(b.data) ? b.data[0] : b.data;
if (!d?.key?.id) return [];

const instance = String(b.instance ?? '');
if (!instance || instance === CONFIG.CENTRAL_INSTANCE) return [];

const jid = String(d.key.remoteJid ?? '');
if (!jid || /@g\.us$|@broadcast$|@newsletter$/.test(jid)) return [];

// Número da cliente. Contas novas do WhatsApp vêm como @lid; o número real vem em remoteJidAlt/senderPn.
const doJid = (j) => (String(j ?? '').endsWith('@s.whatsapp.net') ? String(j).split('@')[0].split(':')[0] : '');
const telefone = doJid(jid) || doJid(d.key.remoteJidAlt) || doJid(d.key.senderPn) || doJid(d.remoteJidAlt) || '';
if (telefone && semNove(telefone) === semNove(CONFIG.CENTRAL_NUMERO)) return [];
if (CONFIG.SO_ESTES_NUMEROS.length && !d.key.fromMe && !CONFIG.SO_ESTES_NUMEROS.includes(telefone)) return [];

const ts = Number(d.messageTimestamp?.low ?? d.messageTimestamp ?? 0);
if (ts && Date.now() / 1000 - ts > CONFIG.MAX_IDADE_SEG) return [];

// Tipo e texto
const m0 = d.message ?? {};
const m = m0.ephemeralMessage?.message ?? m0.viewOnceMessage?.message ?? m0.viewOnceMessageV2?.message ?? m0;
const mt = String(d.messageType ?? '');
let tipo = 'outro';
let texto = '';
if (m.reactionMessage || m.protocolMessage || m.pollUpdateMessage || mt === 'reactionMessage' || mt === 'protocolMessage') return [];
if (m.conversation != null || m.extendedTextMessage) {
  tipo = 'texto';
  texto = m.conversation ?? m.extendedTextMessage?.text ?? '';
} else if (m.audioMessage) {
  tipo = 'audio';
} else if (m.imageMessage) {
  tipo = 'imagem';
  texto = m.imageMessage.caption ?? '';
} else if (m.buttonsResponseMessage || m.templateButtonReplyMessage || m.listResponseMessage) {
  tipo = 'texto';
  texto = m.buttonsResponseMessage?.selectedDisplayText ?? m.templateButtonReplyMessage?.selectedDisplayText
    ?? m.listResponseMessage?.title ?? '';
} else if (m.videoMessage) {
  texto = m.videoMessage.caption ? `[vídeo] ${m.videoMessage.caption}` : '[a cliente mandou um vídeo]';
} else if (m.stickerMessage) {
  texto = '[figurinha]';
} else if (m.documentMessage || m.documentWithCaptionMessage) {
  texto = '[a cliente mandou um documento]';
} else if (m.locationMessage) {
  texto = '[a cliente mandou uma localização]';
} else if (m.contactMessage || m.contactsArrayMessage) {
  texto = '[a cliente mandou um contato]';
} else {
  texto = '[mensagem que não é texto]';
}

return [{
  json: {
    supabase: CONFIG.SUPABASE_URL.replace(/\/+$/, ''),
    evolution: CONFIG.EVOLUTION_URL.replace(/\/+$/, ''),
    central: CONFIG.CENTRAL_INSTANCE,
    instance,
    jid,
    telefone,
    numero: telefone || jid, // para onde responder
    chave: `${instance}:${telefone || jid}`,
    fromMe: d.key.fromMe === true,
    msgId: String(d.key.id),
    pushName: String(d.pushName ?? '').slice(0, 60),
    tipo,
    texto: String(texto).slice(0, 4000),
  },
}];
