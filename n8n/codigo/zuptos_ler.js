// ===================== CONFIG (edite aqui) =====================
const CONFIG = {
  SUPABASE_URL: 'https://paoaebcxucoqbfhrytip.supabase.co',
  ZUPTOS_SECRET: '',    // segredo SÓ da Zuptos (não é o webhook_secret dos outros fluxos): o mesmo que vai na URL como ?t=...
  PRODUTO: '01a257a6-451f-73ef-aa9b-7e15d35165e0', // id do produto da Bela na Zuptos (vazio = aceita qualquer produto)
};
// ===============================================================
// A Zuptos chama /webhook/bela-zuptos?t=<ZUPTOS_SECRET> quando acontece algo numa venda ou assinatura.
// Formato visto num aviso real (pix_approved): event, status, sale_id, customer{name,email,phone_number},
// products[{id,name,offer_name}], fiscal{total_value}, plan{...}. Os nomes mais comuns de outros formatos
// também são procurados, e o aviso vai para o banco (assinatura_eventos.bruto) mesmo quando não é entendido.

if (!CONFIG.ZUPTOS_SECRET) throw new Error('Preencha ZUPTOS_SECRET no nó Ler evento.');
const j = $json;
const token = String(j.query?.t ?? j.headers?.['x-bela-secret'] ?? '');
if (token !== CONFIG.ZUPTOS_SECRET) return [];

const corpo = (j.body && typeof j.body === 'object') ? j.body : {};

// O que vai para o banco: o aviso sem dados pessoais que a Bela não usa (CPF, endereço, IP, QR do Pix)
const guardar = JSON.parse(JSON.stringify(corpo));
if (guardar.customer) { delete guardar.customer.document; delete guardar.customer.address; }
if (guardar.tracking) delete guardar.tracking.ip;
if (guardar.payment) { delete guardar.payment.qrcode; delete guardar.payment.qrcode_image; delete guardar.payment.boleto_line; delete guardar.payment.boleto_url; }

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
// nome legível primeiro (oferta/plano), id só se não houver nome
const produto = achar(/^(offer_name|plan_name|product_name|produto)$/, (v) => typeof v === 'string' && v !== '')
  ?? corpo.products?.[0]?.name ?? corpo.plan?.name
  ?? achar(/^(product|product_id|offer_id|plan_id)$/, (v) => typeof v === 'string' || typeof v === 'number');

// valor: aceita número ou texto ("R$ 1.234,56"); prefere o total cobrado da Zuptos (fiscal.total_value)
function reais(v) {
  if (typeof v === 'number') return v;
  let t = String(v ?? '').replace(/[^\d,.-]/g, '');
  if (!t) return NaN;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  return Number(t);
}
const valorBruto = corpo.fiscal?.total_value
  ?? achar(/^(total_value|amount|value|valor|total|total_price|charge_amount|price|preco)$/, (v) => !Number.isNaN(reais(v)));
let valor = valorBruto === undefined || Number.isNaN(reais(valorBruto)) ? null : reais(valorBruto);
if (valor !== null && typeof valorBruto === 'number' && Number.isInteger(valor) && valor >= 1000) valor = valor / 100; // centavos

// Tipo do evento: primeiro os campos de evento, depois os de status
function classificar(txt) {
  const t = String(txt ?? '').toLowerCase();
  if (!t) return null;
  if (/chargeback|contesta/.test(t)) return 'chargeback';
  if (/refund|reembols|estorn/.test(t)) return 'reembolsada';
  if (/cancel/.test(t)) return 'cancelada';
  if (/refus|recus|declin|fail|falh|negad|overdue|atras|unpaid|inadimpl|expired|expirad/.test(t)) return 'recusada';
  if (/pend|aguard|waiting|gerad|generated|boleto_impresso|printed|abandon/.test(t)) return 'pendente';
  if (/approv|aprovad|paid|pago|pagamento_confirmado|complete|conclu|confirm|renew|renov|^active$|^ativa$/.test(t)) return 'aprovada';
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
      p_bruto: guardar,
    },
  },
}];
