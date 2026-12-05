"""Gera n8n/bela-teste.json: o "Testar a Bela" do painel.

    python n8n/gerar_teste.py

Usa o MESMO prompt do atendimento (codigo/montar_prompt.js) e a agenda real para ver horários,
mas nada é gravado: marcar, remarcar, cancelar etc. são simulados.
Quem chama é a edge function bela-testar (supabase/functions/bela-testar).
"""
from lib import Fluxo, fa

N = "$('Normalizar').first().json"
f = Fluxo("Bela · teste", N + ".supabase")

f.webhook("Webhook teste", "bela-teste", 0, 400, responde_no_fim=True)
f.codigo("Normalizar", "teste_normalizar.js", 220, 400)
f.rpc("Buscar config", "bela_config_studio", "{ p_studio: " + N + ".studio_id }", 440, 400)
f.codigo("Config pronta", "// No teste a Bela responde mesmo antes de ser ativada\n"
         "const c = $input.first()?.json;\nreturn c?.studio?.id ? [{ json: c }] : [];", 660, 400)
f.codigo("Juntar mensagens", "return [{ json: { mensagem: " + N + ".texto, imagemId: null } }];", 880, 400)
f.codigo("Contexto da cliente", "// Cliente de teste: sempre nova, sem horários marcados\n"
         "return [{ json: { nova: true, cliente: null, agendamentos_futuros: [], lista_espera: [], "
         "oferta_vaga_pendente: false, mensagens_bela: [] } }];", 1100, 400)
f.codigo("Montar prompt", "montar_prompt.js", 1320, 400)
f.cadeia("Webhook teste", "Normalizar", "Buscar config", "Config pronta", "Juntar mensagens",
         "Contexto da cliente", "Montar prompt")

f.agente("Bela", 1540, 400)
f.liga("Montar prompt", "Bela")
f.modelo("OpenAI", "Bela", 1320, 700)
f.memoria("Memória do teste", "Bela", 1460, 700, ttl=3600, janela=20)

MP = "$('Montar prompt').first().json"
SERVICOS = (fa("servicos", "ids dos serviços (da lista SERVIÇOS), separados por vírgula") +
            ".split(',').map(s => s.trim()).filter(Boolean)")
f.ferramenta_rpc("ver_horarios", "Bela", "bela_ver_horarios",
                 "Mostra os horários livres reais da agenda para um ou mais serviços, num dia ou num intervalo de dias. "
                 "Use SEMPRE antes de oferecer horários. Devolve 'horarios' (cada um com 'inicio' e 'quando'); "
                 "se o período estiver cheio, devolve 'proximos_livres'.",
                 "{ p_studio: " + MP + ".studio_id, p_servicos: " + SERVICOS + ", "
                 "p_de: " + fa("de", "primeiro dia, no formato AAAA-MM-DD") + ", "
                 "p_ate: " + fa("ate", "último dia, no formato AAAA-MM-DD (o mesmo de 'de' para um dia só)") + ", "
                 "p_turno: " + fa("turno", "manha, tarde, noite ou qualquer") + ", p_limite: 12 }", 1600, 700)

AG = {"agendamento_id": {"type": "string", "description": "id do horário marcado (da lista da cliente)"}}
SIMULADAS = [
    ("agendar", "Marca o horário depois que a cliente confirmou serviço, dia e hora.",
     {"nome": {"type": "string", "description": "nome da cliente"},
      "servicos": {"type": "string", "description": "ids dos serviços, separados por vírgula"},
      "inicio": {"type": "string", "description": "o valor 'inicio' exatamente como veio de ver_horarios"}},
     "return 'ok: horário marcado. Confirme dia, hora, serviço e valor e mande o endereço. Se o studio cobra sinal, "
     "explique o Pix como está nas regras.';"),
    ("remarcar", "Muda um horário já marcado da cliente para outro horário livre.",
     {**AG, "novo_inicio": {"type": "string", "description": "o valor 'inicio' de ver_horarios"}},
     "return 'ok: horário remarcado.';"),
    ("cancelar", "Cancela um horário marcado da cliente, quando ela pedir claramente.",
     {**AG, "motivo": {"type": "string", "description": "motivo em poucas palavras"}},
     "return 'ok: horário cancelado.';"),
    ("confirmar_presenca", "Confirma que a cliente vai comparecer num horário marcado.", AG,
     "return 'ok: presença confirmada.';"),
    ("entrar_lista_espera", "Coloca a cliente na lista de espera de um dia sem horário livre.",
     {"servico_id": {"type": "string", "description": "id do serviço"},
      "dia": {"type": "string", "description": "AAAA-MM-DD"},
      "turno": {"type": "string", "description": "manha, tarde, noite ou qualquer"}},
     "return 'ok: ela entrou na lista de espera, posição 1.';"),
    ("responder_oferta_vaga", "Registra a resposta da cliente a uma vaga oferecida pela lista de espera.",
     {"aceita": {"type": "boolean", "description": "true se ela quer a vaga"}},
     "return 'erro: não há oferta de vaga pendente para esta cliente.';"),
    ("enviar_fotos", "Envia para a cliente fotos de trabalhos de um serviço. As fotos vão logo depois da sua mensagem.",
     {"servico_id": {"type": "string", "description": "id do serviço (da lista SERVIÇOS)"}},
     "return 'ok: as fotos vão logo depois da sua mensagem. Não mande links.';"),
    ("chamar_profissional", "Avisa a profissional que ela precisa responder esta cliente pessoalmente "
     "(saúde, reclamação, desconto, cliente irritada, ou algo que você não sabe).",
     {"motivo": {"type": "string", "description": "saude, reclamacao, desconto, irritada ou outro"},
      "resumo": {"type": "string", "description": "o que a cliente quer, em uma frase"}},
     "return 'ok: a profissional foi avisada. Diga à cliente que ela vai responder em breve.';"),
]
for i, (nome, desc, props, js) in enumerate(SIMULADAS):
    f.ferramenta_js(nome, "Bela", desc, {"type": "object", "properties": props, "required": list(props)}, js,
                    1760 + 150 * i, 700)

f.codigo("Resposta do teste", "teste_resposta.js", 1980, 400)
f.no("Responder ao painel", "n8n-nodes-base.respondToWebhook", 1.1,
     {"respondWith": "json", "responseBody": "={{ JSON.stringify($json) }}", "options": {}}, 2200, 400)
f.cadeia("Bela", "Resposta do teste", "Responder ao painel")

f.nota("## Bela · teste\nO \"Testar a Bela\" do painel. A edge function `bela-testar` confere o login e chama "
       "`/webhook/bela-teste` com `x-bela-secret`.\nMesmo prompt do atendimento; horários reais; **nada é gravado**.\n\n"
       "**Antes de ativar:** edite o CONFIG no nó *Normalizar*.", -40, 620, 520, 200, 6)

f.salvar("bela-teste.json")
