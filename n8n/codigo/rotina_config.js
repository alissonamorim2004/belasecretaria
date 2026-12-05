// ===================== CONFIG (edite aqui) =====================
const CONFIG = {
  SUPABASE_URL: 'https://paoaebcxucoqbfhrytip.supabase.co',
  EVOLUTION_URL: 'https://SUA-EVOLUTION.exemplo.com', // sem barra no final
  WEBHOOK_SECRET: '',               // o MESMO valor de config_sistema.webhook_secret no Supabase
};
// ===============================================================
// Cada mensagem sai pela instância do próprio studio (a da profissional também: vai para a conversa dela com ela mesma).
// Duas entradas chegam aqui: o relógio (a cada 10 min) e o aviso de vaga liberada que o banco manda.

const base = {
  supabase: CONFIG.SUPABASE_URL.replace(/\/+$/, ''),
  evolution: CONFIG.EVOLUTION_URL.replace(/\/+$/, ''),
};
if (/SUA-EVOLUTION/.test(base.evolution)) throw new Error('Preencha EVOLUTION_URL no nó Config.');

const j = $json;
const veioDoWebhook = j.headers !== undefined && j.body !== undefined;
if (!veioDoWebhook) {
  return [{ json: { ...base, funcao: 'bela_rotina_coletar', corpo: {} } }];
}

if (!CONFIG.WEBHOOK_SECRET) throw new Error('Preencha WEBHOOK_SECRET no nó Config (igual ao config_sistema.webhook_secret).');
if (String(j.headers['x-bela-secret'] ?? '') !== CONFIG.WEBHOOK_SECRET) return [];
const studio = String(j.body?.studio_id ?? '');
const inicio = String(j.body?.inicio ?? '');
if (!/^[0-9a-f-]{36}$/i.test(studio) || Number.isNaN(Date.parse(inicio))) return [];
return [{ json: { ...base, funcao: 'bela_rotina_vaga', corpo: { p_studio: studio, p_inicio: inicio } } }];
