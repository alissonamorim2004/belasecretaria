// ===================== CONFIG (edite aqui) =====================
const CONFIG = {
  SUPABASE_URL: 'https://paoaebcxucoqbfhrytip.supabase.co',
  WEBHOOK_SECRET: '', // o MESMO valor de config_sistema.webhook_secret no Supabase
};
// ===============================================================
// "Testar a Bela" no painel: a profissional conversa como se fosse uma cliente.
// Quem chama é a edge function bela-testar (que já conferiu o login e achou o studio dela).
if (!CONFIG.WEBHOOK_SECRET) throw new Error('Preencha WEBHOOK_SECRET no nó Normalizar (igual ao config_sistema.webhook_secret).');
const j = $json;
if (String(j.headers?.['x-bela-secret'] ?? '') !== CONFIG.WEBHOOK_SECRET) return [];
const b = j.body ?? {};
const studio = String(b.studio_id ?? '');
const sessao = String(b.sessao ?? '').replace(/[^a-z0-9-]/gi, '').slice(0, 40);
const texto = String(b.mensagem ?? '').trim().slice(0, 800);
if (!/^[0-9a-f-]{36}$/i.test(studio) || !sessao || !texto) return [];

// Mesmo formato do fluxo de entrada, para usar o MESMO prompt (montar_prompt.js)
return [{
  json: {
    supabase: CONFIG.SUPABASE_URL.replace(/\/+$/, ''),
    evolution: '',
    dono: '',
    proprio: false,
    studio_id: studio,
    instance: 'teste',
    jid: '',
    telefone: '5500000000000',
    numero: '',
    chave: `teste:${studio}:${sessao}`,
    fromMe: false,
    msgId: `teste-${Date.now()}`,
    pushName: 'Cliente de teste',
    tipo: 'texto',
    texto,
  },
}];
