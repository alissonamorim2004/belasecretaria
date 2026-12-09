// Escreve as mensagens da rotina e define a ordem e o intervalo de cada envio.
// Confirmação e reforço saem como enquete (Confirmar / Cancelar): o voto volta pela entrada
// (bela_enquete_voto) e muda o horário na agenda na hora.
// Nada de disparo: uma mensagem por vez, intercalando os números, e cada número manda
// no máximo uma mensagem a cada 40–90 s.
const cfg = $('Config').first().json;
const r = $input.first()?.json ?? {};
const itens = [...(r.clientes ?? []), ...(r.profissionais ?? [])].filter((i) => i && i.numero);
if (!itens.length) return [];

const sorteia = (lista) => lista[Math.floor(Math.random() * lista.length)];
const reais = (v) => 'R$ ' + Number(v ?? 0).toFixed(2).replace('.', ',').replace(',00', '');
const telBonito = (t) => {
  const d = String(t ?? '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
  return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
    : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : String(t ?? '');
};

// Datas no fuso do studio
const partes = (iso, tz) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('pt-BR', {
    timeZone: tz, weekday: 'long', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  const diaIso = new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date(iso));
  return { semana: p.weekday.replace('-feira', ''), dia: `${p.day}/${p.month}`, hora: `${p.hour}:${p.minute}`, diaIso };
};
const hojeIso = (tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date());
const quandoLongo = (iso, tz) => {
  const p = partes(iso, tz);
  const hoje = hojeIso(tz);
  const amanha = new Date(Date.parse(hoje + 'T12:00:00Z') + 86400000).toISOString().slice(0, 10);
  if (p.diaIso === hoje) return `hoje às ${p.hora}`;
  if (p.diaIso === amanha) return `amanhã às ${p.hora}`;
  return `${p.semana} (${p.dia}) às ${p.hora}`;
};

function paraCliente(i) {
  const e = i.estilo ?? {};
  const tz = e.timezone || 'America/Porto_Velho';
  const emo = (s) => (e.usa_emoji === false ? '' : s);
  const nome = i.nome ? `, ${i.nome}` : '';
  const oi = sorteia([`Oi${nome}!`, `Olá${nome}!`, `Oi${nome}, tudo bem?`]);
  const studio = e.nome_studio || 'studio';
  const apres = e.apresentacao === 'tom_dela' ? '' : ` Aqui é a Bela, do ${studio}.`;
  const d = i.dados ?? {};
  const ag = d.agendamento ?? {};
  const servs = (ag.servicos ?? []).map((s) => s.nome).join(' + ') || 'seu atendimento';
  const final = e.chama_de_amor ? sorteia([' Te espero, amor!', ' Beijo, flor!', '']) : '';

  switch (i.tipo) {
    case 'confirmacao':
      return `${oi}${apres} ${sorteia(['Passando para confirmar', 'Vim confirmar'])} seu horário de ` +
        `*${quandoLongo(ag.inicio, tz)}*: ${servs}${emo(' 💅')}\n\n` +
        'Responde *1* para confirmar ou *2* se precisar remarcar.';
    case 'reforco':
      return `${oi} ${sorteia(['Lembrando', 'Só lembrando'])} que seu horário é *${quandoLongo(ag.inicio, tz)}* ` +
        `(${servs}). Posso confirmar?\n\nResponde *1* para confirmar ou *2* se precisar remarcar.${final}`;
    case 'sinal_expirado':
      return `${oi} Como o comprovante do sinal não chegou no prazo, o horário de ${quandoLongo(ag.inicio, tz)} foi liberado.\n\n` +
        `Se ainda quiser, me chama aqui que eu vejo outro horário pra você${emo(' 💕')}`;
    case 'retorno': {
      const hs = (d.horarios ?? []).map((h) => `*${quandoLongo(h.inicio, tz)}*`);
      const ofertas = hs.length > 1 ? `Tenho ${hs[0]} ou ${hs[1]} livres` : `Tenho ${hs[0]} livre`;
      const ultimo = String(d.ultimo_servico || d.servico || 'atendimento').toLowerCase();
      return `${oi}${apres} ${sorteia(['Já está chegando a hora', 'Tá chegando a hora'])} da manutenção do seu ${ultimo}` +
        `${emo(' ✨')}\n\n${ofertas} para ${d.servico}. Quer que eu reserve ${hs.length > 1 ? 'um deles' : 'pra você'}?`;
    }
    case 'lista_espera':
      return `${oi} Abriu uma vaga *${quandoLongo(d.inicio, tz)}* para ${d.servico}, no dia que você queria${emo(' 🙌')}\n\n` +
        'Quer ficar com ela? Me responde em até 15 minutos que eu já reservo.';
    default:
      return '';
  }
}

// Enquete de confirmação. A pergunta é texto puro (enquete não tem negrito) e cabe em 255 caracteres.
const OPCOES = ['✅ Confirmar', '❌ Cancelar'];
function enquete(i) {
  const e = i.estilo ?? {};
  const tz = e.timezone || 'America/Porto_Velho';
  const emo = (s) => (e.usa_emoji === false ? '' : s);
  const nome = i.nome ? `, ${i.nome}` : '';
  const studio = e.nome_studio || 'studio';
  const apres = e.apresentacao === 'tom_dela' ? '' : ` Aqui é a Bela, do ${studio}.`;
  const ag = i.dados?.agendamento ?? {};
  const servs = (ag.servicos ?? []).map((s) => s.nome).join(' + ');
  const quando = quandoLongo(ag.inicio, tz);
  const monta = (comServicos) => {
    const oque = comServicos && servs ? ` (${servs})` : '';
    return i.tipo === 'confirmacao'
      ? `${sorteia([`Oi${nome}!`, `Olá${nome}!`])}${apres} Vim confirmar seu horário de ${quando}${oque}${emo(' 💅')}\n\nVocê confirma?`
      : `${sorteia([`Oi${nome}!`, `Olá${nome}!`])} Lembrando que seu horário é ${quando}${oque}.\n\nVocê confirma?`;
  };
  let nomeEnquete = monta(true);
  if (nomeEnquete.length > 255) nomeEnquete = monta(false);
  return nomeEnquete.slice(0, 255);
}

function paraProfissional(i) {
  const d = i.dados ?? {};
  const tz = i.estilo?.timezone || 'America/Porto_Velho';
  if (i.tipo === 'resumo_dia') {
    const linhas = (d.agendamentos ?? []).map((a) => {
      const p = partes(a.inicio, tz);
      const sit = a.sinal_pendente ? ' ⏳ sinal' : a.confirmado ? ' ✅' : '';
      return `${p.hora} · ${a.cliente?.nome || telBonito(a.cliente?.telefone)} · ${(a.servicos ?? []).map((s) => s.nome).join(' + ')}${sit}`;
    });
    const nome = i.nome ? `, ${i.nome}` : '';
    return `☀️ Bom dia${nome}! Sua agenda de hoje:\n\n${linhas.join('\n')}\n\n` +
      `${d.total} atendimento${d.total > 1 ? 's' : ''} · ${d.confirmados} confirmado${d.confirmados === 1 ? '' : 's'}` +
      ` · previsto ${reais(d.faturamento_previsto)}` +
      (d.sinais_pendentes ? `\n${d.sinais_pendentes} sinal(is) ainda não pago(s)` : '') +
      '\n\nPara mudar algo, é só me falar aqui. Ex.: "cancela a das 14h" ou "bloqueia sexta à tarde".';
  }
  if (i.tipo === 'aviso_profissional' && d.motivo === 'sinal_expirado') {
    const a = d.agendamento ?? {};
    return `⏳ *Horário liberado*\n${a.cliente?.nome || 'Cliente'} · ${telBonito(a.cliente?.telefone)}\n` +
      `${(a.servicos ?? []).map((s) => s.nome).join(' + ')}\n${a.quando}\n` +
      'O comprovante do sinal não chegou no prazo. Avisei a cliente e, se tiver lista de espera, ofereço a vaga.';
  }
  return '';
}

// Escreve
const prontos = [];
for (const i of itens) {
  let texto = (i.canal === 'cliente' ? paraCliente(i) : paraProfissional(i)).trim();
  if (!texto) continue;
  // Para a profissional: marca invisível, para a entrada não ler como pedido dela na conversa "Você"
  if (i.canal !== 'cliente') texto += '\u2063';
  const instancia = i.instance;
  if (!instancia) continue;
  if (i.canal === 'cliente' && (i.tipo === 'confirmacao' || i.tipo === 'reforco')) {
    const pergunta = enquete(i);
    prontos.push({
      item: i,
      instancia,
      texto: `${pergunta}\n[enquete: ${OPCOES.join(' / ')}]`,
      url: `${cfg.evolution}/message/sendPoll/${instancia}`,
      body: { number: String(i.numero), name: pergunta, selectableCount: 1, values: OPCOES,
        delay: Math.min(5000, 1200 + pergunta.length * 20) },
    });
    continue;
  }
  prontos.push({
    item: i,
    instancia,
    texto,
    url: `${cfg.evolution}/message/sendText/${instancia}`,
    body: { number: String(i.numero), text: texto, delay: Math.min(5000, 1200 + texto.length * 20) },
  });
}

// Intercala os números (round-robin) e espaça: cada número manda no máximo 1 mensagem a cada 40–90 s
const filas = new Map();
for (const p of prontos) {
  if (!filas.has(p.instancia)) filas.set(p.instancia, []);
  filas.get(p.instancia).push(p);
}
const saida = [];
while ([...filas.values()].some((f) => f.length)) {
  const ativos = [...filas.values()].filter((f) => f.length);
  for (const f of ativos) {
    const p = f.shift();
    const intervalo = 40 + Math.random() * 50;
    p.espera = saida.length === 0 ? 1 : Math.max(4, Math.round(intervalo / ativos.length));
    saida.push({ json: p });
  }
}
return saida;
