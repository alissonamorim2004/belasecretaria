// Resposta ao voto na enquete de confirmação. O banco (bela_enquete_voto) já mudou o horário;
// aqui só escreve a resposta para a cliente e, se ela cancelou, o aviso para a profissional.
const v = $('Normalizar').first().json;
const r = $input.first()?.json ?? {};
if (!r.ok) return [];

const MARCA = '⁣'; // invisível: impede que a entrada leia o aviso como pedido dela
const a = r.agendamento ?? {};
const e = r.estilo ?? {};
const tz = e.timezone || 'America/Porto_Velho';
const emo = (s) => (e.usa_emoji === false ? '' : s);
const sorteia = (lista) => lista[Math.floor(Math.random() * lista.length)];
const nome = r.nome ? `, ${r.nome}` : '';
const servs = (a.servicos ?? []).map((s) => s.nome).join(' + ');
const telBonito = (t) => {
  const d = String(t ?? '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
  return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
    : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : String(t ?? '');
};

const partes = (iso) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('pt-BR', {
    timeZone: tz, weekday: 'long', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  const diaIso = new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date(iso));
  return { semana: p.weekday.replace('-feira', ''), dia: `${p.day}/${p.month}`, hora: `${p.hour}:${p.minute}`, diaIso };
};
const quando = (() => {
  if (!a.inicio) return a.quando ?? '';
  const p = partes(a.inicio);
  const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date());
  const amanha = new Date(Date.parse(hoje + 'T12:00:00Z') + 86400000).toISOString().slice(0, 10);
  if (p.diaIso === hoje) return `hoje às ${p.hora}`;
  if (p.diaIso === amanha) return `amanhã às ${p.hora}`;
  return `${p.semana} (${p.dia}) às ${p.hora}`;
})();
const amor = e.chama_de_amor ? sorteia([' Te espero, amor!', ' Beijo, flor!', '']) : '';

let paraCliente = '';
let paraProfissional = '';
switch (r.acao) {
  case 'confirmado':
    paraCliente = `${sorteia(['Confirmado', 'Prontinho, confirmado', 'Combinado'])}${nome}! ` +
      `Te espero *${quando}*${emo(' 💅')}${amor}`;
    break;
  case 'cancelado':
    paraCliente = `Pronto${nome}, cancelei seu horário de *${quando}*.\n\n` +
      `Se quiser marcar outro dia, é só me chamar aqui${emo(' 💕')}`;
    paraProfissional = `❌ *Cancelado pela cliente (enquete)*\n${a.cliente?.nome || r.nome || 'Cliente'} · ` +
      `${telBonito(a.cliente?.telefone || v.telefone)}\n${servs}\n${a.quando ?? quando}\nO horário ficou livre na agenda.`;
    break;
  case 'ja_cancelado':
    if (r.opcao === 'confirmar') {
      paraCliente = `Esse horário de *${quando}* já tinha sido cancelado${nome}. Quer que eu veja outro horário pra você?`;
    }
    break;
  case 'sinal_pendente':
    paraCliente = `Seu horário de *${quando}* ainda está esperando o comprovante do sinal${nome}. ` +
      'Assim que você mandar aqui, ele fica confirmado.';
    break;
  default: // ja_confirmado, passou: nada a dizer
    break;
}

const itens = [];
const url = `${v.evolution}/message/sendText/${v.instance}`;
// Bela pausada no painel: muda a agenda, mas não fala com a cliente
if (paraCliente && !r.pausada) {
  itens.push({ json: { canal: 'cliente', url, body: { number: v.numero, text: paraCliente, delay: 1500 } } });
}
if (paraProfissional && r.profissional) {
  itens.push({ json: { canal: 'profissional', url, body: { number: String(r.profissional), text: paraProfissional + MARCA, delay: 500 } } });
}
return itens;
