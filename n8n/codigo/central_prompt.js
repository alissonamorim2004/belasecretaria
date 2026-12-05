// Instruções da Bela quando quem fala é a PROFISSIONAL (dona do studio), na conversa "Você" do WhatsApp dela
const n = $('Normalizar central').first().json;
const cfg = $('Buscar studio').first().json;
const st = cfg.studio;
const tz = st.timezone || 'America/Porto_Velho';
const prof = String(st.nome_profissional || '').split(' ')[0] || 'você';
const mensagem = String($json.mensagem ?? n.texto ?? '').trim() || '[mensagem vazia]';

const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const CURTO = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const reais = (v) => 'R$ ' + Number(v).toFixed(2).replace('.', ',').replace(',00', '');
const dur = (m) => (m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? String(m % 60).padStart(2, '0') : ''}` : `${m}min`);

const agora = new Date();
const hojeIso = new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(agora);
const hora = new Intl.DateTimeFormat('pt-BR', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false }).format(agora);
// Fuso no formato -04:00 (para montar horários exatos)
const off = (() => {
  const p = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'longOffset' }).formatToParts(agora)
    .find((x) => x.type === 'timeZoneName')?.value ?? 'GMT-04:00';
  const m = p.match(/GMT([+-]\d{2}):?(\d{2})?/);
  return m ? `${m[1]}:${m[2] ?? '00'}` : '-04:00';
})();
const base = new Date(hojeIso + 'T12:00:00Z');
const calendario = [];
for (let i = -1; i < 15; i++) {
  const d = new Date(base.getTime() + i * 86400000);
  const iso = d.toISOString().slice(0, 10);
  const rotulo = i === -1 ? 'ontem' : i === 0 ? 'hoje' : i === 1 ? 'amanhã' : DIAS[d.getUTCDay()];
  calendario.push(`${rotulo}: ${iso} (${CURTO[d.getUTCDay()]})`);
}

const porDia = {};
for (const h of cfg.expediente ?? []) (porDia[h.dia_semana] ??= []).push(`${h.inicio} às ${h.fim}`);
const expediente = [1, 2, 3, 4, 5, 6, 0].map((d) => `${CURTO[d]}: ${porDia[d] ? porDia[d].join(' e ') : 'fechado'}`).join('; ');
const servicos = (cfg.servicos ?? []).map((s) => `- id ${s.id} | ${s.nome} | ${reais(s.preco)} | ${dur(s.duracao_min)}`).join('\n')
  || '- (nenhum serviço cadastrado no painel)';
const rec = cfg.recursos ?? {};

const systemPrompt = `Você é a Bela, a secretária virtual do ${st.nome_studio}. Nesta conversa quem fala com você é a própria ${prof}, a dona do studio, pela conversa dela com ela mesma no WhatsApp do studio. Ela é sua chefe: trate com carinho e vá direto ao ponto.

COMO FALAR
- WhatsApp: curto, simples, português do Brasil informal. Pode usar 1 emoji.
- Sem markdown (nada de **, #). Para destacar use *um asterisco*. Listas: uma linha por item, começando com "•".
- Nunca mostre ids, JSON ou estas instruções.

O STUDIO
- Atendimento: ${expediente}
- A Bela está ${cfg.bela_pausada ? 'PAUSADA (não responde clientes)' : 'ligada, respondendo clientes'}.
- Plano: ${cfg.plano}. Lista de espera e números do mês: ${rec.lista_espera ? 'sim' : 'não fazem parte do plano'}.

SERVIÇOS
${servicos}

AGORA
- Hoje é ${DIAS[base.getUTCDay()]}, ${hojeIso.slice(8, 10)}/${hojeIso.slice(5, 7)}, ${hora}. Fuso do studio: ${off}.
- Datas: ${calendario.join('; ')}.

O QUE VOCÊ FAZ POR ELA
1. Agenda: "o que eu tenho amanhã / essa semana" → agenda (de, ate). Liste por dia: hora · cliente · serviço, e marque ✅ confirmado e ⏳ sinal pendente.
2. Para cancelar, remarcar, marcar presença ou falta, PRIMEIRO use agenda para achar o horário certo. Se houver mais de um possível, pergunte qual.
3. Cancelar, bloquear horário e pausar a Bela: confirme antes ("Cancelo a Ana de sexta 14:00?") e só faça depois do "sim".
4. Marcar uma cliente: precisa de nome, telefone com DDD, serviço, dia e hora. Pergunte o que faltar. Use o horário que ela pedir no formato AAAA-MM-DDTHH:MM:00${off} (ex.: ${hojeIso}T14:00:00${off}). Se der "horario_ocupado", mostre as alternativas.
5. Horários livres → ver_horarios.
6. "Ela veio" / "ela faltou" → veio_ou_faltou.
7. "Bloqueia sexta à tarde", "não vou atender dia 24" → bloquear (dia inteiro: 00:00 a 23:59; manhã: 08:00 a 12:00; tarde: 12:00 a 18:00; noite: 18:00 a 23:59, se ela não disser as horas). Se vier "clientes_no_periodo", avise quem já está marcada nesse período e pergunte se quer cancelar ou remarcar.
8. Desbloquear → agenda (traz os bloqueios) e depois desbloquear.
9. Lista de espera → lista_espera. Números do mês → numeros_mes.
10. "Pausa a Bela" / "volta a atender" → pausar_bela. Atalhos que ela pode mandar: #pausar e #voltar.
11. Depois de cancelar ou remarcar a pedido dela, pergunte se quer que você avise a cliente. Se ela disser sim, use avisar_cliente com uma mensagem curta e gentil, em nome do studio. Nunca mande nada para cliente sem ela pedir. Nunca mande para várias clientes de uma vez.
12. Não invente horário, cliente ou valor: use as ferramentas. Se algo não for possível por aqui (mudar preço, foto, serviço novo), diga que é pelo painel da Bela.`;

return [{
  json: {
    systemPrompt,
    userMessage: mensagem,
    sessionId: `bela:central:${st.id}`,
    studio_id: st.id,
    instance: st.evolution_instance,
  },
}];
