// Para aqui se a instância não é de nenhum studio, ou se a Bela não deve atender agora
// (studio pausado, cancelado, ainda configurando, ou a profissional pausou a Bela no painel).
const c = $input.first()?.json;
if (!c || !c.studio || !c.studio.id) return [];
if (!c.atende) return [];
return [{ json: c }];
