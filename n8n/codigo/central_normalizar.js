// ===================== CONFIG (edite aqui) =====================
const CONFIG = {
  SUPABASE_URL: 'https://paoaebcxucoqbfhrytip.supabase.co',
  EVOLUTION_URL: 'https://SUA-EVOLUTION.exemplo.com', // sem barra no final
  WEBHOOK_SECRET: '', // o MESMO valor de config_sistema.webhook_secret (e do nó Normalizar da entrada)
};
// ===============================================================
// Não existe número central: a profissional fala com a Bela na conversa "Você" do próprio WhatsApp
// (a instância do studio). O fluxo bela-entrada reconhece essa conversa e encaminha para cá.
// O studio vem da instância, nunca do modelo.

if (!CONFIG.WEBHOOK_SECRET) throw new Error('Preencha WEBHOOK_SECRET no nó Normalizar central (igual ao config_sistema.webhook_secret).');
const req = $json;
if (String(req.headers?.['x-bela-secret'] ?? '') !== CONFIG.WEBHOOK_SECRET) return [];
const b = req.body ?? {};

const instance = String(b.instance ?? '');
const numero = String(b.numero ?? '').replace(/\D/g, '');
const msgId = String(b.msgId ?? '');
if (!instance || !/^\d{10,13}$/.test(numero) || !msgId) return [];

let tipo = b.tipo === 'audio' ? 'audio' : 'texto';
let texto = String(b.texto ?? '');
if (b.tipo === 'imagem') texto = `[foto]${texto ? ' ' + texto : ''}`;
if (tipo === 'texto' && !texto.trim()) return [];

return [{
  json: {
    supabase: CONFIG.SUPABASE_URL.replace(/\/+$/, ''),
    evolution: CONFIG.EVOLUTION_URL.replace(/\/+$/, ''),
    instance,
    apikey: String(b.apikey ?? ''), // chave da instância, conferida com a do studio
    numero, // o número dela mesma: as respostas caem na conversa "Você"
    msgId,
    tipo,
    texto: texto.slice(0, 3000),
  },
}];
