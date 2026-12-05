"""Gera n8n/bela-central.json: a profissional conversa com a Bela pelo número central.

    python n8n/gerar_central.py

Ela pergunta a agenda, marca, remarca, cancela, bloqueia horário, marca presença/falta,
vê a lista de espera e pausa a Bela. O studio vem do número de quem mandou, nunca do modelo.
"""
from lib import CRED_EVOLUTION, CRED_OPENAI, Fluxo, fa

N = "$('Normalizar central').first().json"
f = Fluxo("Bela · central", N + ".supabase")
EVO = "={{ " + N + ".evolution }}"

f.webhook("Webhook central", "bela-central", 0, 400)
f.codigo("Normalizar central", "central_normalizar.js", 220, 400)
f.rpc("Buscar studio", "bela_central_studio", "{ p_telefone: " + N + ".telefone }", 440, 400,
      continua=True, sempre=True)
f.cadeia("Webhook central", "Normalizar central", "Buscar studio")

# ------------------------------------------------------------------ número que não é de nenhum studio
f.portao("Número desconhecido?", "!$json.studio?.id", 660, 160)
f.redis_get("Já respondi esse número?", "bela:central:desconhecido:{{ " + N + ".telefone }}", "respondido", 880, 160)
f.codigo("Resposta para desconhecido", "// Uma resposta educada, uma vez por mês, e nada mais (este número não prospecta)\n"
         "if ($json.respondido) return [];\n"
         "const n = " + N + ";\n"
         "return [{ json: { url: `${n.evolution}/message/sendText/${n.central}`, body: { number: n.numero, delay: 1200, "
         "text: 'Oi! Aqui é a Bela 💅 Este número é só para as profissionais que usam a Bela falarem com a secretária "
         "delas. Se você quer marcar um horário, fale direto no WhatsApp do seu studio.' } } }];", 1100, 160)
f.enviar("Responder desconhecido", 1320, 160)
f.redis_set("Marcar como respondido", "bela:central:desconhecido:{{ " + N + ".telefone }}", "1", 2592000, 1540, 160)
f.liga("Buscar studio", "Número desconhecido?")
f.cadeia("Número desconhecido?", "Já respondi esse número?", "Resposta para desconhecido",
         "Responder desconhecido", "Marcar como respondido")

# ------------------------------------------------------------------ atalhos #pausar / #voltar
ATALHO = "(() => { const t = String(" + N + ".texto ?? '').trim().toLowerCase(); " \
         "return t === '#pausar' ? true : t === '#voltar' ? false : null; })()"
f.portao("É studio?", "!!$json.studio?.id", 660, 400)
f.portao("É atalho?", ATALHO + " !== null", 880, 300)
f.rpc("Pausar ou voltar", "bela_central_pausar",
      "{ p_studio: $('Buscar studio').first().json.studio.id, p_pausar: " + ATALHO + " }", 1100, 300, continua=True)
f.codigo("Resposta do atalho", "const n = " + N + ";\n"
         "const texto = $json.ok ? ($json.bela_pausada\n"
         "  ? '⏸️ Pausei a Bela. Ela não responde nenhuma cliente até você mandar #voltar.'\n"
         "  : '▶️ Voltei! A Bela está respondendo as clientes de novo.')\n"
         "  : 'Não consegui mudar agora 😕 Tenta de novo ou use o painel.';\n"
         "return [{ json: { url: `${n.evolution}/message/sendText/${n.central}`, body: { number: n.numero, text: texto } } }];",
         1320, 300)
f.enviar("Responder atalho", 1540, 300)
f.liga("Buscar studio", "É studio?")
f.liga("É studio?", "É atalho?")
f.cadeia("É atalho?", "Pausar ou voltar", "Resposta do atalho", "Responder atalho")

# ------------------------------------------------------------------ conversa (texto ou áudio)
f.portao("É conversa?", ATALHO + " === null", 880, 520)
f.portao("É áudio?", N + ".tipo === 'audio'", 1100, 460)
f.http("Baixar áudio", EVO + "/chat/getBase64FromMediaMessage/{{ " + N + ".central }}",
       "{ message: { key: { id: " + N + ".msgId } }, convertToMp4: false }", 1320, 460,
       cred=CRED_EVOLUTION, continua=True)
f.no("Arquivo do áudio", "n8n-nodes-base.convertToFile", 1.1,
     {"operation": "toBinary", "sourceProperty": "base64",
      "options": {"fileName": "audio.ogg", "mimeType": "audio/ogg"}}, 1540, 460)
f.no("Transcrever áudio", "n8n-nodes-base.httpRequest", 4.2, {
    "method": "POST", "url": "https://api.openai.com/v1/audio/transcriptions",
    "authentication": "predefinedCredentialType", "nodeCredentialType": "openAiApi",
    "sendBody": True, "contentType": "multipart-form-data",
    "bodyParameters": {"parameters": [
        {"parameterType": "formBinaryData", "name": "file", "inputDataFieldName": "data"},
        {"name": "model", "value": "whisper-1"},
        {"name": "language", "value": "pt"}]},
    "options": {}}, 1760, 460, credentials=CRED_OPENAI, onError="continueRegularOutput")
f.codigo("Texto do áudio", "return [{ json: { mensagem: $json.text ? `[áudio] ${$json.text}` : "
         "'[ela mandou um áudio que não consegui ouvir: peça para escrever]' } }];", 1980, 460)
f.codigo("Texto da mensagem", "return " + N + ".tipo === 'audio' ? [] : [{ json: { mensagem: " + N + ".texto } }];",
         1100, 640)
f.liga("É studio?", "É conversa?")
f.liga("É conversa?", "É áudio?")
f.liga("É conversa?", "Texto da mensagem")
f.cadeia("É áudio?", "Baixar áudio", "Arquivo do áudio", "Transcrever áudio", "Texto do áudio")

# ------------------------------------------------------------------ agente
f.codigo("Montar prompt central", "central_prompt.js", 2200, 560)
f.liga("Texto do áudio", "Montar prompt central")
f.liga("Texto da mensagem", "Montar prompt central")
f.agente("Bela central", 2420, 560, iteracoes=8)
f.liga("Montar prompt central", "Bela central")
f.modelo("OpenAI", "Bela central", 2200, 860, temperatura=0.3)
f.memoria("Memória da central", "Bela central", 2340, 860, ttl=604800, janela=16)

MP = "$('Montar prompt central').first().json"
SERVICOS = (fa("servicos", "ids dos serviços (da lista SERVIÇOS), separados por vírgula") +
            ".split(',').map(s => s.trim()).filter(Boolean)")
AG = fa("agendamento_id", "id do horário (como veio da ferramenta agenda)")
FERRAMENTAS = [
    ("agenda", "bela_central_agenda",
     "Agenda do studio de um dia ou de um período: horários marcados (cliente, serviço, status) e bloqueios. "
     "Use para responder sobre a agenda e para achar o id de um horário antes de mexer nele.",
     "{ p_studio: " + MP + ".studio_id, p_de: " + fa("de", "primeiro dia, AAAA-MM-DD") + ", "
     "p_ate: " + fa("ate", "último dia, AAAA-MM-DD (o mesmo de 'de' para um dia só)") + " }"),
    ("ver_horarios", "bela_ver_horarios",
     "Horários livres reais para um ou mais serviços, num dia ou intervalo.",
     "{ p_studio: " + MP + ".studio_id, p_servicos: " + SERVICOS + ", "
     "p_de: " + fa("de", "primeiro dia, AAAA-MM-DD") + ", p_ate: " + fa("ate", "último dia, AAAA-MM-DD") + ", "
     "p_turno: " + fa("turno", "manha, tarde, noite ou qualquer") + ", p_limite: 8 }"),
    ("marcar", "bela_agendar",
     "Marca um horário para uma cliente a pedido da profissional (pode ser fora das regras de antecedência). "
     "Se der 'horario_ocupado', mostre as 'alternativas'.",
     "{ p_studio: " + MP + ".studio_id, p_telefone: " + fa("telefone", "telefone da cliente com DDD, só números") + ", "
     "p_nome: " + fa("nome", "nome da cliente") + ", p_servicos: " + SERVICOS + ", "
     "p_inicio: " + fa("inicio", "data e hora com fuso, ex.: 2026-12-06T14:00:00-04:00") + ", p_origem: 'central' }"),
    ("remarcar", "bela_central_remarcar",
     "Muda um horário marcado para outro dia/hora.",
     "{ p_studio: " + MP + ".studio_id, p_agendamento: " + AG + ", "
     "p_novo_inicio: " + fa("novo_inicio", "nova data e hora com fuso, ex.: 2026-12-06T14:00:00-04:00") + " }"),
    ("cancelar", "bela_central_cancelar",
     "Cancela um horário marcado (só depois que a profissional confirmou). Libera a vaga para a lista de espera.",
     "{ p_studio: " + MP + ".studio_id, p_agendamento: " + AG + ", "
     "p_motivo: " + fa("motivo", "motivo em poucas palavras, ou 'cancelado pela profissional'") + " }"),
    ("veio_ou_faltou", "bela_central_finalizar",
     "Registra se a cliente veio (concluido) ou faltou. 'concluido' agenda o lembrete de manutenção.",
     "{ p_studio: " + MP + ".studio_id, p_agendamento: " + AG + ", "
     "p_resultado: " + fa("resultado", "concluido ou faltou") + " }"),
    ("bloquear", "bela_bloquear",
     "Bloqueia um período da agenda (folga, compromisso). Devolve as clientes já marcadas nesse período.",
     "{ p_studio: " + MP + ".studio_id, p_dia: " + fa("dia", "dia, AAAA-MM-DD") + ", "
     "p_inicio: " + fa("inicio", "hora inicial HH:MM") + ", p_fim: " + fa("fim", "hora final HH:MM") + ", "
     "p_motivo: " + fa("motivo", "motivo curto, se ela disse; senão vazio") + " }"),
    ("desbloquear", "bela_central_desbloquear",
     "Remove um bloqueio da agenda (o id vem da ferramenta agenda, em 'bloqueios').",
     "{ p_studio: " + MP + ".studio_id, p_bloqueio: " + fa("bloqueio_id", "id do bloqueio") + " }"),
    ("lista_espera", "bela_lista_espera_ver",
     "Quem está na lista de espera dos próximos dias.",
     "{ p_studio: " + MP + ".studio_id }"),
    ("numeros_mes", "bela_numeros_mes",
     "Números do mês: horários marcados pela Bela e valor, confirmações, retornos que viraram horário, "
     "mensagens fora do expediente.",
     "{ p_studio: " + MP + ".studio_id }"),
    ("pausar_bela", "bela_central_pausar",
     "Pausa (true) ou liga de novo (false) a Bela para TODAS as clientes do studio.",
     "{ p_studio: " + MP + ".studio_id, p_pausar: " + fa("pausar", "true para pausar, false para voltar", "boolean") + " }"),
]
for i, (nome, funcao, desc, corpo) in enumerate(FERRAMENTAS):
    f.ferramenta_rpc(nome, "Bela central", funcao, desc, corpo, 2480 + 150 * i, 860)
f.ferramenta_js("avisar_cliente", "Bela central",
                "Manda UMA mensagem para uma cliente pelo WhatsApp do studio. Só quando a profissional pedir.",
                {"type": "object", "properties": {
                    "telefone": {"type": "string", "description": "telefone da cliente com DDD"},
                    "texto": {"type": "string", "description": "mensagem curta e gentil, em nome do studio"}},
                 "required": ["telefone", "texto"]},
                "return 'ok: a mensagem vai ser enviada logo depois da sua resposta.';",
                2480 + 150 * len(FERRAMENTAS), 860)

# ------------------------------------------------------------------ respostas
f.codigo("Preparar respostas", "central_responder.js", 2640, 560)
f.portao("Para a profissional?", "$json.canal === 'profissional'", 2860, 460)
f.portao("Para a cliente?", "$json.canal === 'cliente'", 2860, 660)
f.enviar("Responder profissional", 3080, 460, lote_ms=1000)
f.enviar("Avisar cliente", 3080, 660)
f.redis_set("Lembrar que a Bela mandou", "bela:sent:{{ $json.key?.id ?? 'falhou' }}", "1", 600, 3300, 660,
            continua=True)
f.liga("Bela central", "Preparar respostas")
f.liga("Preparar respostas", "Para a profissional?")
f.liga("Preparar respostas", "Para a cliente?")
f.liga("Para a profissional?", "Responder profissional")
f.cadeia("Para a cliente?", "Avisar cliente", "Lembrar que a Bela mandou")

f.nota("## Bela · central\nWebhook da instância **bela_central** na Evolution → `/webhook/bela-central`.\n"
       "Só conversa com quem tem o número cadastrado como WhatsApp de um studio. Outros números recebem "
       "uma resposta educada, uma vez por mês.\n\n**Antes de ativar:** edite o CONFIG no nó *Normalizar central*.",
       -40, 620, 520, 220, 6)
f.nota("### Ações\nO studio vem do número de quem mandou. As funções do banco conferem se cada horário é daquele studio. "
       "Cancelar, bloquear e pausar: a Bela confirma antes.", 2180, 1040, 1900, 120, 3)

f.salvar("bela-central.json")
