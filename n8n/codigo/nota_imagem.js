// A foto não é comprovante de Pix (ou não deu para ler)
if ($json.eh_comprovante === true && Number($json.valor) > 0) return [];
const o = $json.descricao ? ` O que aparece: ${$json.descricao}.` : '';
return [{
  json: {
    nota: `[SISTEMA: a foto que a cliente mandou não parece um comprovante de Pix.${o} ` +
      'Se ela disse que pagou, peça com gentileza o comprovante do Pix.]',
  },
}];
