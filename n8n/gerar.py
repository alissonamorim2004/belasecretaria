"""Gera n8n/bela-entrada.json (fluxo único de atendimento da Bela, para importar no n8n).

    python n8n/gerar.py

Edite este arquivo, não o JSON. Os códigos JavaScript dos nós ficam em n8n/codigo/*.js.
"""
import json
import pathlib
import uuid

AQUI = pathlib.Path(__file__).parent
COD = AQUI / "codigo"

# Nomes das credenciais no n8n (crie com estes nomes antes de importar e o n8n liga sozinho)
CRED_SUPABASE = {"httpHeaderAuth": {"name": "Bela · Supabase (secret)"}}
CRED_EVOLUTION = {"httpHeaderAuth": {"name": "Bela · Evolution"}}
CRED_OPENAI = {"openAiApi": {"name": "Bela · OpenAI"}}
CRED_REDIS = {"redis": {"name": "Bela · Redis"}}
CRED_POSTGRES = {"postgres": {"name": "Bela · Postgres (memória)"}}

N = "$('Normalizar').first().json"
CFG = "$('Config pronta').first().json"
SUPA = "={{ " + N + ".supabase }}"
EVO = "={{ " + N + ".evolution }}"

nos, conexoes = [], {}


def no(nome, tipo, versao, params, x, y, **extra):
    n = {"parameters": params, "id": str(uuid.uuid4()), "name": nome, "type": tipo,
         "typeVersion": versao, "position": [x, y]}
    n.update(extra)
    nos.append(n)
    return nome


def liga(de, para, tipo="main", saida=0):
    lst = conexoes.setdefault(de, {}).setdefault(tipo, [])
    while len(lst) <= saida:
        lst.append([])
    lst[saida].append({"node": para, "type": tipo, "index": 0})


def cadeia(*nomes):
    for a, b in zip(nomes, nomes[1:]):
        liga(a, b)


def codigo(nome, arquivo_ou_js, x, y):
    js = (COD / arquivo_ou_js).read_text(encoding="utf-8") if arquivo_ou_js.endswith(".js") else arquivo_ou_js
    return no(nome, "n8n-nodes-base.code", 2, {"jsCode": js.strip() + "\n"}, x, y)


def portao(nome, condicao, x, y):
    """Deixa passar só se a condição for verdadeira (sem IF: um Code que devolve [] para o ramo)."""
    return codigo(nome, f"// Deixa passar só quando a condição for verdadeira\n"
                        f"return ({condicao}) ? $input.all() : [];", x, y)


def http(nome, url, corpo, x, y, cred=CRED_SUPABASE, continua=False, sempre=False, **op):
    p = {"method": "POST", "url": url, "authentication": "genericCredentialType",
         "genericAuthType": "httpHeaderAuth", "sendBody": True, "specifyBody": "json",
         "jsonBody": "={{ JSON.stringify(" + corpo + ") }}", "options": op.get("options", {})}
    extra = {"credentials": cred}
    if continua:
        extra["onError"] = "continueRegularOutput"
    if sempre:
        extra["alwaysOutputData"] = True
    return no(nome, "n8n-nodes-base.httpRequest", 4.2, p, x, y, **extra)


def rpc(nome, funcao, corpo, x, y, **kw):
    return http(nome, SUPA + "/rest/v1/rpc/" + funcao, corpo, x, y, **kw)


def redis(nome, params, x, y):
    return no(nome, "n8n-nodes-base.redis", 1, params, x, y, credentials=CRED_REDIS)


def redis_get(nome, chave, prop, x, y, tipo="string"):
    return redis(nome, {"operation": "get", "propertyName": prop, "key": "=" + chave,
                        "keyType": tipo, "options": {}}, x, y)


def redis_set(nome, chave, valor, ttl, x, y):
    return redis(nome, {"operation": "set", "key": "=" + chave, "value": valor, "keyType": "string",
                        "expire": True, "ttl": ttl}, x, y)


def espera(nome, segundos, x, y):
    return no(nome, "n8n-nodes-base.wait", 1.1, {"resume": "timeInterval", "amount": segundos, "unit": "seconds"},
              x, y, webhookId=str(uuid.uuid4()))


def para_arquivo(nome, arquivo, mime, x, y):
    return no(nome, "n8n-nodes-base.convertToFile", 1.1,
              {"operation": "toBinary", "sourceProperty": "base64",
               "options": {"fileName": arquivo, "mimeType": mime}}, x, y)


def baixar_midia(nome, id_expr, x, y):
    return http(nome, EVO + "/chat/getBase64FromMediaMessage/{{ " + N + ".instance }}",
                "{ message: { key: { id: " + id_expr + " } }, convertToMp4: false }", x, y,
                cred=CRED_EVOLUTION, continua=True)


CHAVE = "{{ " + N + ".chave }}"

# ------------------------------------------------------------------ entrada
X = 0
no("Webhook Evolution", "n8n-nodes-base.webhook", 2,
   {"httpMethod": "POST", "path": "bela", "responseMode": "onReceived", "options": {}},
   X, 400, webhookId=str(uuid.uuid4()))
codigo("Normalizar", "normalizar.js", 220, 400)
liga("Webhook Evolution", "Normalizar")

# ------------------------------------------------------------------ a profissional respondeu pelo celular: pausa
portao("É mensagem da profissional?", "$json.evento === 'mensagem' && $json.fromMe === true && !$json.proprio", 440, 160)
espera("Espera 3s", 3, 660, 160)
redis_get("Foi a Bela que mandou?", "bela:sent:{{ " + N + ".msgId }}", "enviada", 880, 160)
portao("Não foi a Bela?", "!$json.enviada", 1100, 160)
redis_set("Pausar a Bela nesta conversa", "bela:pausa:" + CHAVE, "1", 43200, 1320, 160)
liga("Normalizar", "É mensagem da profissional?")
cadeia("É mensagem da profissional?", "Espera 3s", "Foi a Bela que mandou?", "Não foi a Bela?",
       "Pausar a Bela nesta conversa")

# ------------------------------------------------------------------ ela falando com a Bela (conversa "Você")
# Não existe número central: a profissional escreve para ela mesma no WhatsApp do studio e isso vai
# para o fluxo bela-central. O que a própria Bela escreveu ali (avisos, respostas) não volta.
portao("É conversa dela com a Bela?", "$json.evento === 'mensagem' && $json.proprio === true", 440, -300)
espera("Espera 3s (Você)", 3, 660, -300)
redis_get("Foi a Bela que escreveu?", "bela:sent:{{ " + N + ".msgId }}", "enviada", 880, -300)
portao("Foi ela que escreveu?", "!$json.enviada", 1100, -300)
no("Mandar para a central", "n8n-nodes-base.httpRequest", 4.2, {
    "method": "POST", "url": "={{ " + N + ".n8n }}/webhook/bela-central",
    "sendHeaders": True, "headerParameters": {"parameters": [
        {"name": "x-bela-secret", "value": "={{ " + N + ".segredo }}"}]},
    "sendBody": True, "specifyBody": "json",
    "jsonBody": "={{ JSON.stringify({ instance: " + N + ".instance, numero: " + N + ".telefone, msgId: "
                + N + ".msgId, tipo: " + N + ".tipo, texto: " + N + ".texto, apikey: " + N + ".apikey }) }}",
    "options": {}}, 1320, -300, onError="continueRegularOutput")
liga("Normalizar", "É conversa dela com a Bela?")
cadeia("É conversa dela com a Bela?", "Espera 3s (Você)", "Foi a Bela que escreveu?", "Foi ela que escreveu?",
       "Mandar para a central")

# ------------------------------------------------------------------ WhatsApp conectou / desconectou
portao("Mudou a conexão?", "$json.evento === 'conexao'", 440, 700)
rpc("Atualizar status do WhatsApp", "bela_evolution_status",
    "{ p_instance: $json.instance, p_estado: $json.estado, p_token: $json.apikey }", 660, 700, continua=True)
liga("Normalizar", "Mudou a conexão?")
liga("Mudou a conexão?", "Atualizar status do WhatsApp")

# ------------------------------------------------------------------ voto na enquete de confirmação
# Não passa pelo agente nem pela pausa da conversa: a cliente tocou num botão que a Bela mandou.
portao("É voto na enquete?", "$json.evento === 'voto'", 440, 1000)
rpc("Registrar voto", "bela_enquete_voto",
    "{ p_instance: $json.instance, p_token: $json.apikey, p_telefone: $json.telefone, "
    "p_enquete: $json.enquete, p_opcao: $json.opcao }", 660, 1000, continua=True)
codigo("Responder voto", "voto_responder.js", 880, 1000)
no("Enviar resposta do voto", "n8n-nodes-base.httpRequest", 4.2, {
    "method": "POST", "url": "={{ $json.url }}",
    "authentication": "genericCredentialType", "genericAuthType": "httpHeaderAuth",
    "sendBody": True, "specifyBody": "json", "jsonBody": "={{ JSON.stringify($json.body) }}",
    "options": {"batching": {"batch": {"batchSize": 1, "batchInterval": 1200}}}},
   1100, 1000, credentials=CRED_EVOLUTION, onError="continueRegularOutput")
redis_set("Lembrar resposta do voto", "bela:sent:{{ $json.key?.id ?? 'x' }}", "1", 600, 1320, 1000)
liga("Normalizar", "É voto na enquete?")
cadeia("É voto na enquete?", "Registrar voto", "Responder voto", "Enviar resposta do voto",
       "Lembrar resposta do voto")

# ------------------------------------------------------------------ mensagem da cliente
portao("É mensagem da cliente?", "$json.evento === 'mensagem' && $json.fromMe !== true", 440, 400)
rpc("Buscar config", "bela_config", "{ p_instance: " + N + ".instance }", 660, 400, continua=True, sempre=True)
codigo("Config pronta", "config_pronta.js", 880, 400)
redis_get("Está pausada?", "bela:pausa:" + CHAVE, "pausada", 1100, 400)
portao("Não está pausada?", "!$json.pausada", 1320, 400)
rpc("Registrar mensagem", "bela_registrar_mensagem",
    "{ p_studio: " + CFG + ".studio.id, p_telefone: " + N + ".telefone || 'desconhecido' }",
    1540, 160, continua=True)
liga("Normalizar", "É mensagem da cliente?")
cadeia("É mensagem da cliente?", "Buscar config", "Config pronta", "Está pausada?", "Não está pausada?")
liga("Não está pausada?", "Registrar mensagem")

# ------------------------------------------------------------------ áudio vira texto
portao("É áudio?", N + ".tipo === 'audio'", 1540, 300)
baixar_midia("Baixar áudio", N + ".msgId", 1760, 300)
para_arquivo("Arquivo do áudio", "audio.ogg", "audio/ogg", 1980, 300)
no("Transcrever áudio", "n8n-nodes-base.httpRequest", 4.2, {
    "method": "POST", "url": "https://api.openai.com/v1/audio/transcriptions",
    "authentication": "predefinedCredentialType", "nodeCredentialType": "openAiApi",
    "sendBody": True, "contentType": "multipart-form-data",
    "bodyParameters": {"parameters": [
        {"parameterType": "formBinaryData", "name": "file", "inputDataFieldName": "data"},
        {"name": "model", "value": "whisper-1"},
        {"name": "language", "value": "pt"}]},
    "options": {}}, 2200, 300, credentials=CRED_OPENAI, onError="continueRegularOutput")
codigo("Texto do áudio", "texto_audio.js", 2420, 300)
codigo("Não é áudio?", "nao_audio.js", 1540, 500)
liga("Não está pausada?", "É áudio?")
liga("Não está pausada?", "Não é áudio?")
cadeia("É áudio?", "Baixar áudio", "Arquivo do áudio", "Transcrever áudio", "Texto do áudio")

# ------------------------------------------------------------------ junta mensagens seguidas (8 s)
redis("Guardar no buffer", {"operation": "push", "list": "=bela:buf:" + CHAVE,
                            "messageData": "={{ JSON.stringify($json) }}", "tail": True}, 2640, 500)
redis_set("Marcar última", "bela:last:" + CHAVE, "={{ " + N + ".msgId }}", 120, 2860, 500)
espera("Espera 8s", 8, 3080, 500)
redis_get("Ler última", "bela:last:" + CHAVE, "ultima", 3300, 500)
portao("É a última mensagem?", "String($json.ultima) === String(" + N + ".msgId)", 3520, 500)
redis_get("Ler buffer", "bela:buf:" + CHAVE, "buffer", 3740, 500, tipo="list")
redis("Limpar buffer", {"operation": "delete", "key": "=bela:buf:" + CHAVE}, 3960, 500)
codigo("Juntar mensagens", "juntar.js", 4180, 500)
liga("Texto do áudio", "Guardar no buffer")
liga("Não é áudio?", "Guardar no buffer")
cadeia("Guardar no buffer", "Marcar última", "Espera 8s", "Ler última", "É a última mensagem?",
       "Ler buffer", "Limpar buffer", "Juntar mensagens")

# ------------------------------------------------------------------ contexto e comprovante de Pix
rpc("Contexto da cliente", "bela_cliente_contexto",
    "{ p_studio: " + CFG + ".studio.id, p_telefone: " + N + ".telefone }", 4400, 500)
LER = ("(() => { const j = $('Juntar mensagens').first().json; const c = $('Contexto da cliente').first().json; "
       "return !!(j.imagemId && " + CFG + ".regras?.sinal && (c.agendamentos_futuros ?? []).some(a => a.sinal_pendente)); })()")
portao("Ler comprovante?", LER, 4620, 300)
codigo("Sem comprovante para ler?", "// Segue direto quando não há foto para conferir como comprovante\n"
       "return " + LER + " ? [] : [{ json: { nota: '' } }];", 4620, 700)
baixar_midia("Baixar imagem", "$('Juntar mensagens').first().json.imagemId", 4840, 300)
no("Analisar comprovante", "n8n-nodes-base.httpRequest", 4.2, {
    "method": "POST", "url": "https://api.openai.com/v1/chat/completions",
    "authentication": "predefinedCredentialType", "nodeCredentialType": "openAiApi",
    "sendBody": True, "specifyBody": "json",
    "jsonBody": "={{ JSON.stringify({ model: 'gpt-4.1-mini', max_tokens: 300, response_format: { type: 'json_object' }, "
                "messages: [{ role: 'user', content: [ { type: 'text', text: 'Esta imagem é um comprovante de Pix ou de "
                "transferência bancária? Responda só em JSON: {\"eh_comprovante\": true|false, \"valor\": número ou null, "
                "\"recebedor\": \"nome de quem recebeu\" ou null, \"data\": \"dd/mm/aaaa\" ou null, \"descricao\": \"o que "
                "aparece na imagem, em poucas palavras\"}' }, { type: 'image_url', image_url: { url: 'data:' + "
                "($json.mimetype || 'image/jpeg') + ';base64,' + $json.base64 } } ] }] }) }}",
    "options": {}}, 5060, 300, credentials=CRED_OPENAI, onError="continueRegularOutput")
codigo("Interpretar comprovante", "interpretar_comprovante.js", 5280, 300)
portao("É comprovante?", "$json.eh_comprovante === true && Number($json.valor) > 0", 5500, 200)
codigo("Nota da imagem", "nota_imagem.js", 5500, 400)
para_arquivo("Arquivo do comprovante", "comprovante.jpg", "image/jpeg", 5720, 200)
no("Salvar comprovante", "n8n-nodes-base.httpRequest", 4.2, {
    "method": "POST",
    "url": SUPA + "/storage/v1/object/bela-comprovantes/{{ $('Interpretar comprovante').first().json.caminho }}",
    "authentication": "genericCredentialType", "genericAuthType": "httpHeaderAuth",
    "sendHeaders": True, "headerParameters": {"parameters": [{"name": "x-upsert", "value": "true"}]},
    "sendBody": True, "contentType": "binaryData", "inputDataFieldName": "data", "options": {}},
   5940, 200, credentials=CRED_SUPABASE, onError="continueRegularOutput")
rpc("Registrar sinal", "bela_agente_sinal_pago",
    "{ p_studio: " + CFG + ".studio.id, p_telefone: " + N + ".telefone, "
    "p_valor: Number($('Interpretar comprovante').first().json.valor), "
    "p_comprovante_path: $json.Key ? $('Interpretar comprovante').first().json.caminho : null }",
    6160, 200, continua=True)
codigo("Nota do sinal", "nota_sinal.js", 6380, 200)
liga("Juntar mensagens", "Contexto da cliente")
liga("Contexto da cliente", "Ler comprovante?")
liga("Contexto da cliente", "Sem comprovante para ler?")
cadeia("Ler comprovante?", "Baixar imagem", "Analisar comprovante", "Interpretar comprovante")
liga("Interpretar comprovante", "É comprovante?")
liga("Interpretar comprovante", "Nota da imagem")
cadeia("É comprovante?", "Arquivo do comprovante", "Salvar comprovante", "Registrar sinal", "Nota do sinal")

# ------------------------------------------------------------------ agente
codigo("Montar prompt", "montar_prompt.js", 6600, 500)
for origem in ("Nota do sinal", "Nota da imagem", "Sem comprovante para ler?"):
    liga(origem, "Montar prompt")

no("Bela", "@n8n/n8n-nodes-langchain.agent", 1.7, {
    "promptType": "define", "text": "={{ $json.userMessage }}",
    "options": {"systemMessage": "={{ $json.systemPrompt }}", "maxIterations": 10,
                "returnIntermediateSteps": True}},
   6820, 500, onError="continueRegularOutput")
liga("Montar prompt", "Bela")

no("OpenAI", "@n8n/n8n-nodes-langchain.lmChatOpenAi", 1.2, {
    "model": {"__rl": True, "mode": "list", "value": "gpt-4.1-mini", "cachedResultName": "gpt-4.1-mini"},
    "options": {"temperature": 0.4}}, 6500, 800, credentials=CRED_OPENAI)
liga("OpenAI", "Bela", "ai_languageModel")

# Memória no Postgres (tabela n8n.bela_memoria, usuário bela_n8n): fica guardada e dá para consultar
no("Memória da conversa", "@n8n/n8n-nodes-langchain.memoryPostgresChat", 1.3, {
    "sessionIdType": "customKey", "sessionKey": "={{ $json.sessionId }}",
    "tableName": "bela_memoria", "contextWindowLength": 20}, 6660, 800, credentials=CRED_POSTGRES)
liga("Memória da conversa", "Bela", "ai_memory")

MP = "$('Montar prompt').first().json"


def fa(chave, desc, tipo="string"):
    assert '"' not in desc
    return f"$fromAI('{chave}', \"{desc}\", '{tipo}')"


INICIO = ("o valor 'inicio' exatamente como veio de ver_horarios, com o fuso no fim "
          "(ex.: 2026-12-08T13:00:00+00:00); se a cliente escolheu numa mensagem anterior, chame ver_horarios de novo")


def com_fuso(expr):
    """Rede de segurança: horário sem fuso no fim (Z, +00:00, -0400) é lido como horário do studio, não UTC."""
    return ("(v => /([zZ]|[+-]\\d{2}:?\\d{2})$/.test(String(v).trim()) ? String(v).trim() : String(v).trim() + "
            + MP + ".fuso)(" + expr + ")")


SERVICOS = (fa("servicos", "ids dos serviços (da lista SERVIÇOS), separados por vírgula") +
            ".split(',').map(s => s.trim()).filter(Boolean)")

FERRAMENTAS = [
    ("ver_horarios", "bela_ver_horarios",
     "Mostra os horários livres reais da agenda para um ou mais serviços, num dia ou num intervalo de dias. "
     "Use SEMPRE antes de oferecer horários. Devolve 'horarios' (cada um com 'inicio' e 'quando'); "
     "se o período estiver cheio, devolve 'proximos_livres'.",
     "{ p_studio: " + MP + ".studio_id, p_servicos: " + SERVICOS + ", "
     "p_de: " + fa("de", "primeiro dia, no formato AAAA-MM-DD") + ", "
     "p_ate: " + fa("ate", "último dia, no formato AAAA-MM-DD (o mesmo de 'de' para um dia só)") + ", "
     "p_turno: " + fa("turno", "manha, tarde, noite ou qualquer") + ", p_limite: 6 }"),
    ("agendar", "bela_agendar",
     "Marca o horário depois que a cliente confirmou serviço, dia e hora. "
     "Se der 'horario_ocupado', ofereça as 'alternativas'. Se vier 'sinal', explique o Pix.",
     "{ p_studio: " + MP + ".studio_id, p_telefone: " + MP + ".telefone, "
     "p_nome: " + fa("nome", "nome da cliente") + ", p_servicos: " + SERVICOS + ", "
     "p_inicio: " + com_fuso(fa("inicio", INICIO)) + ", p_origem: 'bela' }"),
    ("remarcar", "bela_agente_remarcar",
     "Muda um horário já marcado da cliente para outro horário livre (confira antes com ver_horarios).",
     "{ p_studio: " + MP + ".studio_id, p_telefone: " + MP + ".telefone, "
     "p_agendamento: " + fa("agendamento_id", "id do horário marcado (da lista da cliente)") + ", "
     "p_novo_inicio: " + com_fuso(fa("novo_inicio", INICIO)) + " }"),
    ("cancelar", "bela_agente_cancelar",
     "Cancela um horário marcado da cliente, quando ela pedir claramente.",
     "{ p_studio: " + MP + ".studio_id, p_telefone: " + MP + ".telefone, "
     "p_agendamento: " + fa("agendamento_id", "id do horário marcado (da lista da cliente)") + ", "
     "p_motivo: " + fa("motivo", "motivo em poucas palavras, se ela disse; senão 'cliente pediu'") + " }"),
    ("confirmar_presenca", "bela_agente_confirmar",
     "Confirma que a cliente vai comparecer num horário marcado (por exemplo, quando ela responde '1').",
     "{ p_studio: " + MP + ".studio_id, p_telefone: " + MP + ".telefone, "
     "p_agendamento: " + fa("agendamento_id", "id do horário marcado (da lista da cliente)") + " }"),
    ("entrar_lista_espera", "bela_lista_espera_entrar",
     "Coloca a cliente na lista de espera de um dia sem horário livre. Só se a LISTA DE ESPERA estiver disponível.",
     "{ p_studio: " + MP + ".studio_id, p_telefone: " + MP + ".telefone, "
     "p_nome: " + fa("nome", "nome da cliente") + ", "
     "p_servico: " + fa("servico_id", "id do serviço (da lista SERVIÇOS)") + ", "
     "p_dia: " + fa("dia", "dia desejado, no formato AAAA-MM-DD") + ", "
     "p_turno: " + fa("turno", "manha, tarde, noite ou qualquer") + " }"),
    ("responder_oferta_vaga", "bela_lista_espera_responder",
     "Registra a resposta da cliente a uma vaga oferecida pela lista de espera (aceita true ou false).",
     "{ p_studio: " + MP + ".studio_id, p_telefone: " + MP + ".telefone, "
     "p_aceita: " + fa("aceita", "true se ela quer a vaga, false se não quer", "boolean") + " }"),
]
for i, (nome, funcao, desc, corpo) in enumerate(FERRAMENTAS):
    no(nome, "n8n-nodes-base.httpRequestTool", 4.2, {
        "toolDescription": desc, "method": "POST", "url": SUPA + "/rest/v1/rpc/" + funcao,
        "authentication": "genericCredentialType", "genericAuthType": "httpHeaderAuth",
        "sendBody": True, "specifyBody": "json", "jsonBody": "={{ JSON.stringify(" + corpo + ") }}",
        "options": {}}, 6820 + 160 * i, 800, credentials=CRED_SUPABASE)
    liga(nome, "Bela", "ai_tool")

for i, (nome, desc, schema, js) in enumerate([
    ("enviar_fotos",
     "Envia para a cliente fotos de trabalhos de um serviço. As fotos vão logo depois da sua mensagem.",
     {"type": "object", "properties": {"servico_id": {"type": "string", "description": "id do serviço (da lista SERVIÇOS)"}},
      "required": ["servico_id"]},
     "return 'ok: as fotos vão logo depois da sua mensagem. Não mande links.';"),
    ("chamar_profissional",
     "Avisa a profissional que ela precisa responder esta cliente pessoalmente "
     "(saúde, reclamação, desconto, cliente irritada, ou algo que você não sabe).",
     {"type": "object", "properties": {
         "motivo": {"type": "string", "description": "saude, reclamacao, desconto, irritada ou outro"},
         "resumo": {"type": "string", "description": "o que a cliente quer, em uma frase"}},
      "required": ["motivo", "resumo"]},
     "return 'ok: a profissional foi avisada. Diga à cliente que ela vai responder em breve.';"),
]):
    no(nome, "@n8n/n8n-nodes-langchain.toolCode", 1.1, {
        "name": nome, "description": desc, "language": "javaScript", "jsCode": js,
        "specifyInputSchema": True, "schemaType": "manual",
        "inputSchema": json.dumps(schema, ensure_ascii=False, indent=2)},
       6820 + 160 * (len(FERRAMENTAS) + i), 800)
    liga(nome, "Bela", "ai_tool")

# ------------------------------------------------------------------ envios
codigo("Preparar envios", "preparar_envios.js", 7260, 500)
portao("Para a cliente?", "$json.canal === 'cliente'", 7480, 400)
portao("Para a profissional?", "$json.canal === 'profissional'", 7480, 600)
no("Enviar para a cliente", "n8n-nodes-base.httpRequest", 4.2, {
    "method": "POST", "url": "={{ $json.url }}",
    "authentication": "genericCredentialType", "genericAuthType": "httpHeaderAuth",
    "sendBody": True, "specifyBody": "json", "jsonBody": "={{ JSON.stringify($json.body) }}",
    "options": {"batching": {"batch": {"batchSize": 1, "batchInterval": 1200}}}},
   7700, 400, credentials=CRED_EVOLUTION, onError="continueRegularOutput")
redis_set("Lembrar que a Bela mandou", "bela:sent:{{ $json.key?.id ?? 'x' }}", "1", 600, 7920, 400)
no("Avisar a profissional", "n8n-nodes-base.httpRequest", 4.2, {
    "method": "POST", "url": "={{ $json.url }}",
    "authentication": "genericCredentialType", "genericAuthType": "httpHeaderAuth",
    "sendBody": True, "specifyBody": "json", "jsonBody": "={{ JSON.stringify($json.body) }}",
    "options": {"batching": {"batch": {"batchSize": 1, "batchInterval": 1200}}}},
   7700, 600, credentials=CRED_EVOLUTION, onError="continueRegularOutput")
no("Registrar aviso", "n8n-nodes-base.httpRequest", 4.2, {
    "method": "POST", "url": SUPA + "/rest/v1/envios",
    "authentication": "genericCredentialType", "genericAuthType": "httpHeaderAuth",
    "sendHeaders": True, "headerParameters": {"parameters": [{"name": "Prefer", "value": "return=minimal"}]},
    "sendBody": True, "specifyBody": "json",
    "jsonBody": "={{ JSON.stringify({ studio_id: " + CFG + ".studio.id, tipo: 'aviso_profissional', "
                "status: $json.key ? 'enviado' : 'erro', erro: $json.key ? null : String($json.error?.message ?? $json.message ?? 'falha no envio').slice(0, 300) }) }}",
    "options": {}}, 7920, 600, credentials=CRED_SUPABASE, onError="continueRegularOutput")
liga("Bela", "Preparar envios")
liga("Preparar envios", "Para a cliente?")
liga("Preparar envios", "Para a profissional?")
cadeia("Para a cliente?", "Enviar para a cliente", "Lembrar que a Bela mandou")
cadeia("Para a profissional?", "Avisar a profissional", "Registrar aviso")
redis_set("Lembrar aviso", "bela:sent:{{ $json.key?.id ?? 'x' }}", "1", 600, 7920, 760)
liga("Avisar a profissional", "Lembrar aviso")

# ------------------------------------------------------------------ notas no canvas
def nota(texto, x, y, w, h, cor=4):
    no("Nota " + str(len(nos)), "n8n-nodes-base.stickyNote", 1,
       {"content": texto, "width": w, "height": h, "color": cor}, x, y)


nota("## Bela · entrada\nUm fluxo só para todos os studios. A config vem do Supabase a cada mensagem "
     "(`bela_config`, pela instância da Evolution).\n\n**Antes de ativar:** edite o bloco CONFIG no nó "
     "*Normalizar* e escolha as credenciais (veja `n8n/README.md`).", -40, 620, 460, 220, 6)
nota("### Profissional respondeu pelo celular\nA Bela fica 12 h sem responder aquela cliente. Mensagens que a "
     "própria Bela mandou não contam (chave `bela:sent:<id>` no Redis).", 420, -20, 1100, 140, 3)
nota("### Conversa \"Você\" = falar com a Bela\nNão existe número central. O que a profissional escreve para ela "
     "mesma vai para o *bela-central*. Avisos e respostas da Bela levam uma marca invisível e a chave "
     "`bela:sent:<id>`, para não voltarem.", 1540, -400, 700, 160, 3)
nota("### Enquete de confirmação\nA cliente toca em Confirmar ou Cancelar e o banco (`bela_enquete_voto`) "
     "muda o horário na hora. A Bela responde a cliente e, se cancelou, avisa a profissional.", 420, 1160, 1100, 120, 3)
nota("### Junta mensagens seguidas\nEspera 8 s: se chegar outra mensagem, só a última execução segue, "
     "levando todas juntas.", 2600, 680, 1700, 120, 3)
nota("### Comprovante de Pix\nSó lê a foto se o plano tem sinal e a cliente tem sinal pendente. "
     "Salva em `bela-comprovantes` e marca o sinal como pago.", 4600, 40, 1980, 120, 3)
nota("### Ferramentas do agente\nO studio e o telefone vêm da mensagem, nunca do modelo. As funções do banco "
     "conferem se o horário é daquela cliente.", 6480, 980, 1800, 120, 3)

fluxo = {"name": "Bela · entrada", "nodes": nos, "connections": conexoes,
         "settings": {"executionOrder": "v1", "saveManualExecutions": True}, "pinData": {}}

nomes = {n["name"] for n in nos}
assert len(nomes) == len(nos), "nomes de nós repetidos"
for de, tipos in conexoes.items():
    assert de in nomes, de
    for saidas in tipos.values():
        for lst in saidas:
            for c in lst:
                assert c["node"] in nomes, c["node"]

(AQUI / "bela-entrada.json").write_text(json.dumps(fluxo, ensure_ascii=False, indent=2), encoding="utf-8")
print(f"ok: {len(nos)} nós -> n8n/bela-entrada.json")
