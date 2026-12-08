// ===================== CONFIG (edite aqui) =====================
const CONFIG = {
  SUPABASE_URL: 'https://paoaebcxucoqbfhrytip.supabase.co',
  WEBHOOK_SECRET: '',   // o MESMO valor de config_sistema.webhook_secret (vai na URL da Zuptos como ?t=...)
  PRODUTO: '',          // opcional: id ou nome do produto da Bela na Zuptos. Vazio = aceita qualquer produto.
};
// ===============================================================
// A Zuptos chama /webhook/bela-zuptos?t=<WEBHOOK_SECRET> quando acontece algo numa venda ou assinatura.
// Ainda não temos o formato oficial do corpo: este nó procura os campos pelos nomes mais comuns
// e manda TUDO para o banco (assinatura_eventos.bruto), inclusive o que não entendeu.

if (!CONFIG.WEBHOOK_SECRET) throw new Error('Preencha WEBHOOK_SECRET no nó Ler evento (igual ao config_sistema.webhook_secret).');
const j = $json;
const token = String(j.query?.t ?? j.headers?.['x-bela-secret'] ?? '');
if (token !== CONFIG.WEBHOOK_SECRET) return [];

const corpo = (j.body && typeof j.body === 'object') ? j.body : {};

// Percorre o objeto e devolve [caminho, valor] de todas as folhas
function folhas(o, base = '', out = []) {
  if (o === null || o === undefined) return out;
  if (Array.isArray(o)) { o.forEach((v, i) => folhas(v, `${base}[${i}]`, out)); return out; }
  if (typeof o === 'object') { for (const [k, v] of Object.entries(o)) folhas(v, base ? `${base}.${k}` : k, out); return out; }
  out.push([base, o]);
  return out;
}
const todas = folhas(corpo);
const chave = (p) => p.split('.').pop().replace(/\[\d+\]$/, '').toLowerCase();
const PESSOA = /(customer|buyer|client|cliente|comprador|subscriber|assinante|user|payer)/i;

// Primeiro valor cuja chave casa com a regex; prefere os que estão dentro do bloco da compradora
function achar(re, teste = (v) => v !== '' && v !== null) {
  const cands = todas.filter(([p, v]) => re.test(chave(p)) && teste(v));
  const pessoa = cands.find(([p]) => PESSOA.test(p));
  return (pessoa ?? cands[0])?.[1];
}

const email = achar(/^(e-?mail|email_address|customer_email|buyer_email)$/, (v) => /@/.test(String(v)));
const nome = achar(/^(name|nome|full_name|nome_completo|customer_name|buyer_name)$/, (v) => typeof v === 'string' && v.trim().length > 1);
const telefone = achar(/^(phone|telefone|celular|whatsapp|mobile|phone_number|cellphone)$/, (v) => String(v).replace(/\D/g, '').length >= 10);
// id da venda: nunca o id da compradora; prefere o id da cobrança ao da assinatura
let ref;
for (const k of ['transaction_id', 'sale_id', 'order_id', 'purchase_id', 'venda_id', 'charge_id', 'subscription_id', 'transaction', 'code', 'codigo', 'id']) {
  const achado = todas.find(([p, v]) => chave(p) === k && !PESSOA.test(p) && (typeof v === 'string' || typeof v === 'number') && String(v) !== '');
  if (achado) { ref = achado[1]; break; }
}
const produto = achar(/^(product_name|produto|product|offer_name|plan_name|product_id|offer_id|plan_id)$/,
  (v) => typeof v === 'string' || typeof v === 'number');
const valorBruto = achar(/^(amount|value|valor|price|preco|total|total_price|charge_amount)$/,
  (v) => !Number.isNaN(Number(String(v).replace(',', '.'))));
let valor = valorBruto === undefined ? null : Number(String(valorBruto).replace(',', '.'));
if (valor !== null && Number.isInteger(valor) && valor >= 1000) valor = valor / 100; // valor em centavos

// Tipo do evento: primeiro os campos de evento, depois os de status
function classificar(txt) {
  const t = String(txt ?? '').toLowerCase();
  if (!t) return null;
  if (/chargeback|contesta/.test(t)) return 'chargeback';
  if (/refund|reembols|estorn/.test(t)) return 'reembolsada';
  if (/cancel/.test(t)) return 'cancelada';
  if (/refus|recus|declin|fail|falh|negad|overdue|atras|unpaid|inadimpl|expired|expirad/.test(t)) return 'recusada';
  if (/pend|aguard|waiting|gerad|generated|boleto_impresso|printed|abandon/.test(t)) return 'pendente';
  if (/approv|aprovad|paid|^pago$|pagamento_confirmado|complete|conclu|confirm|renew|renov|^active$|^ativa$/.test(t)) return 'aprovada';
  return null;
}
const EVENTO = /^(event|evento|type|tipo|trigger|webhook_event|event_type|event_name|action)$/;
const STATUS = /^(status|payment_status|sale_status|order_status|subscription_status|transaction_status|situacao)$/;
let tipo = null;
for (const [p, v] of todas.filter(([p]) => EVENTO.test(chave(p)))) { tipo = classificar(v); if (tipo) break; }
if (!tipo) for (const [p, v] of todas.filter(([p]) => STATUS.test(chave(p)))) { tipo = classificar(v); if (tipo) break; }

// Produto da Bela (se configurado): ignora vendas de outros produtos, mas o evento ainda fica guardado
if (CONFIG.PRODUTO && !JSON.stringify(corpo).toLowerCase().includes(CONFIG.PRODUTO.toLowerCase())) tipo = 'outro_produto';

return [{
  json: {
    supabase: CONFIG.SUPABASE_URL.replace(/\/+$/, ''),
    corpo: {
      p_tipo: tipo ?? 'desconhecido',
      p_email: email ? String(email).trim() : null,
      p_nome: nome ? String(nome).trim() : null,
      p_telefone: telefone ? String(telefone).replace(/\D/g, '') : null,
      p_ref: ref !== undefined ? String(ref) : null,
      p_produto: produto !== undefined ? String(produto) : null,
      p_valor: valor,
      p_bruto: corpo,
    },
  },
}];
