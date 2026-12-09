// ===================== CONFIG (edite aqui) =====================
const CONFIG = {
  SUPABASE_URL: 'https://paoaebcxucoqbfhrytip.supabase.co',
  EVOLUTION_URL: 'https://SUA-EVOLUTION.exemplo.com', // sem barra no final
  N8N_URL: 'https://SEU-N8N.exemplo.com',             // sem barra: para onde vão as conversas da profissional com a Bela
  WEBHOOK_SECRET: '',               // o MESMO valor de config_sistema.webhook_secret (protege o /webhook/bela-central)
  WEBHOOK_TOKEN: '',                // se preencher, a URL do webhook na Evolution precisa ter ?t=ESTE_TOKEN
                                    // (use o mesmo valor de config_sistema.webhook_secret: o painel já cria assim)
  SO_ESTES_NUMEROS: [],             // para testar: a Bela só responde estes números (vazio = responde todo mundo)
  MAX_IDADE_SEG: 300,               // ignora mensagens mais velhas que isso (reenvio após queda)
};
// ===============================================================
// Uma Evolution só, uma instância por studio (criada quando ela conecta o WhatsApp no painel).
// Todas mandam messages.upsert para cá; o studio sai do nome da instância (studios.evolution_instance).
// A conversa da profissional com ela mesma ("Você", no WhatsApp dela) é o canal dela com a Bela:
// vai para o fluxo bela-central. Tudo o que a Bela escreve para a profissional termina com MARCA,
// para nunca ser lido de volta como pedido dela (além da chave bela:sent:<id> no Redis).
const MARCA = '\u2063';
const semNove = (t) => (String(t).length === 13 ? String(t).slice(0, 4) + String(t).slice(5) : String(t));

const req = $json;
const b = req.body ?? req;
if (CONFIG.WEBHOOK_TOKEN && String(req.query?.t ?? '') !== CONFIG.WEBHOOK_TOKEN) return [];

const evento = String(b.event ?? '').toLowerCase().replace(/_/g, '.');
// WhatsApp conectou/desconectou: atualiza o status no painel
if (evento === 'connection.update') {
  const c = Array.isArray(b.data) ? b.data[0] : b.data;
  const inst = String(b.instance ?? '');
  if (!inst || !c?.state) return [];
  return [{ json: { evento: 'conexao', supabase: CONFIG.SUPABASE_URL.replace(/\/+$/, ''), instance: inst,
    estado: String(c.state), apikey: String(b.apikey ?? '') } }];
}
if (evento !== 'messages.upsert') return [];

const d = Array.isArray(b.data) ? b.data[0] : b.data;
if (!d?.key?.id) return [];

const instance = String(b.instance ?? '');
if (!instance) return [];

const jid = String(d.key.remoteJid ?? '');
if (!jid || /@g\.us$|@broadcast$|@newsletter$/.test(jid)) return [];

// Número da cliente. Contas novas do WhatsApp vêm como @lid; o número real vem em remoteJidAlt/senderPn.
const doJid = (j) => (String(j ?? '').endsWith('@s.whatsapp.net') ? String(j).split('@')[0].split(':')[0] : '');
const telefone = doJid(jid) || doJid(d.key.remoteJidAlt) || doJid(d.key.senderPn) || doJid(d.remoteJidAlt) || '';
// Dono da instância (o número do studio). Mensagem dela para ela mesma = conversa com a Bela.
const dono = doJid(b.sender);
const proprio = d.key.fromMe === true && !!telefone && !!dono && semNove(telefone) === semNove(dono);
if (CONFIG.SO_ESTES_NUMEROS.length && !d.key.fromMe && !CONFIG.SO_ESTES_NUMEROS.includes(telefone)) return [];

const ts = Number(d.messageTimestamp?.low ?? d.messageTimestamp ?? 0);
if (ts && Date.now() / 1000 - ts > CONFIG.MAX_IDADE_SEG) return [];

// Tipo e texto
const m0 = d.message ?? {};
const m = m0.ephemeralMessage?.message ?? m0.viewOnceMessage?.message ?? m0.viewOnceMessageV2?.message ?? m0;
const mt = String(d.messageType ?? '');
let tipo = 'outro';
let texto = '';

// Voto na enquete de confirmação (Confirmar / Cancelar). A Evolution abre o voto e manda o nome da
// opção em pollUpdateMessage.vote.selectedOptions (ou em pollUpdates[].name). Vai direto para o banco
// (bela_enquete_voto), sem passar pelo agente. Voto que não veio aberto (só hash) é ignorado lá.
if (m.pollUpdateMessage || mt === 'pollUpdateMessage') {
  if (d.key.fromMe) return [];
  const pu = m.pollUpdateMessage ?? {};
  const nomeOpcao = (o) => (typeof o === 'string' ? o : o?.name ?? o?.optionName ?? '');
  let escolhidas = (pu.vote?.selectedOptions ?? []).map(nomeOpcao);
  if (!escolhidas.some(Boolean)) {
    escolhidas = (d.pollUpdates ?? pu.pollUpdates ?? [])
      .filter((o) => !Array.isArray(o?.voters) || o.voters.length > 0).map(nomeOpcao);
  }
  return [{ json: {
    evento: 'voto',
    apikey: String(b.apikey ?? ''),
    supabase: CONFIG.SUPABASE_URL.replace(/\/+$/, ''),
    evolution: CONFIG.EVOLUTION_URL.replace(/\/+$/, ''),
    instance,
    telefone,
    numero: telefone || jid,
    msgId: String(d.key.id),
    enquete: String(pu.pollCreationMessageKey?.id ?? ''),
    opcao: escolhidas.filter(Boolean).join(' | ').slice(0, 200),
  } }];
}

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

if (proprio && String(texto).includes(MARCA)) return []; // foi a Bela que escreveu

// Resposta em cima de outra mensagem (ex.: "esse" citando uma foto que a Bela mandou).
// A Evolution v2 manda o contextInfo no data; versões antigas, dentro da própria mensagem.
const ctx = d.contextInfo ?? m.extendedTextMessage?.contextInfo ?? m.imageMessage?.contextInfo
  ?? m.audioMessage?.contextInfo ?? m.videoMessage?.contextInfo ?? m.stickerMessage?.contextInfo ?? null;
let citada = '';
const q = ctx?.quotedMessage;
if (q) {
  const qm = q.ephemeralMessage?.message ?? q.viewOnceMessage?.message ?? q.viewOnceMessageV2?.message ?? q;
  const legenda = (x) => (x?.caption ? `: ${x.caption}` : '');
  const conteudo = qm.conversation ?? qm.extendedTextMessage?.text
    ?? (qm.imageMessage ? `[foto${legenda(qm.imageMessage)}]` : null)
    ?? (qm.videoMessage ? `[vídeo${legenda(qm.videoMessage)}]` : null)
    ?? (qm.audioMessage ? '[áudio]' : null)
    ?? (qm.documentMessage ? '[documento]' : null)
    ?? '[mensagem]';
  const limpo = String(conteudo).split(MARCA).join('').replace(/\s+/g, ' ').trim().slice(0, 300);
  const autor = doJid(ctx.participant);
  const deQuem = !autor || proprio ? '' : semNove(autor) === semNove(dono) ? ' sua mensagem' : ' mensagem dela';
  citada = `[respondendo à${deQuem || ' mensagem'}: "${limpo}"]`;
  if (tipo !== 'audio') texto = `${citada} ${texto}`.trim(); // o áudio ganha a citação depois da transcrição
}

return [{
  json: {
    evento: 'mensagem',
    apikey: String(b.apikey ?? ''), // chave da instância, conferida com a do studio em "Config pronta"
    supabase: CONFIG.SUPABASE_URL.replace(/\/+$/, ''),
    evolution: CONFIG.EVOLUTION_URL.replace(/\/+$/, ''),
    n8n: CONFIG.N8N_URL.replace(/\/+$/, ''),
    segredo: CONFIG.WEBHOOK_SECRET,
    instance,
    dono,
    proprio,
    jid,
    telefone,
    numero: telefone || jid, // para onde responder
    chave: `${instance}:${telefone || jid}`,
    fromMe: d.key.fromMe === true,
    msgId: String(d.key.id),
    pushName: String(d.pushName ?? '').slice(0, 60),
    tipo,
    texto: String(texto).slice(0, 4000),
    citada,
  },
}];
