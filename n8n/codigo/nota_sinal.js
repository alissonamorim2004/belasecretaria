// Resultado do registro do sinal, como aviso para o agente (e para avisar a profissional)
const r = $input.first()?.json ?? {};
const i = $('Interpretar comprovante').first().json;
const s = $('Config pronta').first().json.regras?.sinal ?? {};
const reais = (v) => 'R$ ' + Number(v).toFixed(2).replace('.', ',').replace(',00', '');
const norm = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

let nota;
if (r.ok) {
  nota = `[SISTEMA: a cliente mandou o comprovante do sinal (${reais(i.valor)}) e o sinal JÁ FOI REGISTRADO. ` +
    `O horário ${r.agendamento?.quando ?? ''} está garantido. Agradeça e confirme.]`;
} else if (r.erro === 'valor_divergente') {
  nota = `[SISTEMA: o comprovante é de ${reais(i.valor)}, mas o sinal é ${reais(s.valor)}. O sinal NÃO foi registrado. ` +
    'Explique com gentileza e peça a diferença.]';
} else if (r.erro === 'sinal_expirado') {
  nota = '[SISTEMA: o prazo do sinal já tinha acabado e o horário foi liberado. Peça desculpas e ofereça ver horários de novo ' +
    '(use ver_horarios). Diga que a profissional vai ver o Pix que ela já mandou.]';
} else {
  nota = `[SISTEMA: a cliente mandou um comprovante de ${reais(i.valor)}, mas não deu para registrar (${r.erro ?? 'erro'}). ` +
    'Diga que a profissional vai conferir e use chamar_profissional.]';
}

const primeiro = norm(s.pix_nome).split(/\s+/)[0];
const palavras = norm(i.recebedor).split(/[^a-z]+/);
const recebedorDiferente = Boolean(r.ok && primeiro && i.recebedor && !palavras.includes(primeiro));

return [{
  json: {
    nota,
    sinal: r.ok ? { valor: i.valor, quando: r.agendamento?.quando ?? '', recebedor: i.recebedor, recebedorDiferente } : null,
    sinalProblema: r.ok ? null : (r.erro ?? 'erro'),
  },
}];
