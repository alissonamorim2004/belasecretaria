// ===================== CONFIG (edite aqui) =====================
const CONFIG = {
  SUPABASE_URL: 'https://paoaebcxucoqbfhrytip.supabase.co',
  EVOLUTION_URL: 'https://SUA-EVOLUTION.exemplo.com', // sem barra no final
  CENTRAL_INSTANCE: 'bela_central', // só mensagens desta instância entram aqui
  WEBHOOK_TOKEN: '',                // se preencher, a URL do webhook na Evolution precisa ter ?t=ESTE_TOKEN
  MAX_IDADE_SEG: 300,
};
// ===============================================================
// Número central da Bela: aqui só conversam as PROFISSIONAIS (pelo número cadastrado no studio).

const req = $json;
const b = req.body ?? req;
if (CONFIG.WEBHOOK_TOKEN && String(req.query?.t ?? '') !== CONFIG.WEBHOOK_TOKEN) return [];

const evento = String(b.event ?? '').toLowerCase().replace(/_/g, '.');
if (evento !== 'messages.upsert') return [];
if (String(b.instance ?? '') !== CONFIG.CENTRAL_INSTANCE) return [];

const d = Array.isArray(b.data) ? b.data[0] : b.data;
if (!d?.key?.id || d.key.fromMe === true) return [];

const jid = String(d.key.remoteJid ?? '');
if (!jid || /@g\.us$|@broadcast$|@newsletter$/.test(jid)) return [];
const doJid = (j) => (String(j ?? '').endsWith('@s.whatsapp.net') ? String(j).split('@')[0].split(':')[0] : '');
const telefone = doJid(jid) || doJid(d.key.remoteJidAlt) || doJid(d.key.senderPn) || doJid(d.remoteJidAlt) || '';
if (!telefone) return [];

const ts = Number(d.messageTimestamp?.low ?? d.messageTimestamp ?? 0);
if (ts && Date.now() / 1000 - ts > CONFIG.MAX_IDADE_SEG) return [];

const m0 = d.message ?? {};
const m = m0.ephemeralMessage?.message ?? m0.viewOnceMessage?.message ?? m0.viewOnceMessageV2?.message ?? m0;
if (m.reactionMessage || m.protocolMessage || m.pollUpdateMessage) return [];
let tipo = 'texto';
let texto = '';
if (m.conversation != null || m.extendedTextMessage) texto = m.conversation ?? m.extendedTextMessage?.text ?? '';
else if (m.audioMessage) tipo = 'audio';
else if (m.imageMessage) texto = `[foto]${m.imageMessage.caption ? ' ' + m.imageMessage.caption : ''}`;
else texto = '[mensagem que não é texto]';

return [{
  json: {
    supabase: CONFIG.SUPABASE_URL.replace(/\/+$/, ''),
    evolution: CONFIG.EVOLUTION_URL.replace(/\/+$/, ''),
    central: CONFIG.CENTRAL_INSTANCE,
    telefone,
    numero: telefone,
    msgId: String(d.key.id),
    tipo,
    texto: String(texto).slice(0, 3000),
  },
}];
