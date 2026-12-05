"""Peças comuns para gerar os fluxos da Bela (rotinas, central, teste).

O fluxo de entrada continua em gerar.py; estes geradores usam a mesma ideia:
edite o .py e o .js, nunca o JSON.
"""
import json
import pathlib
import uuid

AQUI = pathlib.Path(__file__).parent
COD = AQUI / "codigo"

CRED_SUPABASE = {"httpHeaderAuth": {"name": "Bela · Supabase (secret)"}}
CRED_EVOLUTION = {"httpHeaderAuth": {"name": "Bela · Evolution"}}
CRED_OPENAI = {"openAiApi": {"name": "Bela · OpenAI"}}
CRED_REDIS = {"redis": {"name": "Bela · Redis"}}
CRED_POSTGRES = {"postgres": {"name": "Bela · Postgres (memória)"}}


def fa(chave, desc, tipo="string"):
    """Parâmetro que o modelo preenche numa ferramenta."""
    assert '"' not in desc
    return f"$fromAI('{chave}', \"{desc}\", '{tipo}')"


class Fluxo:
    def __init__(self, nome, supa_expr):
        self.nome = nome
        self.nos, self.conexoes = [], {}
        self.SUPA = "={{ " + supa_expr + " }}"

    # ---------------------------------------------------------------- básicos
    def no(self, nome, tipo, versao, params, x, y, **extra):
        n = {"parameters": params, "id": str(uuid.uuid4()), "name": nome, "type": tipo,
             "typeVersion": versao, "position": [x, y]}
        n.update(extra)
        self.nos.append(n)
        return nome

    def liga(self, de, para, tipo="main", saida=0):
        lst = self.conexoes.setdefault(de, {}).setdefault(tipo, [])
        while len(lst) <= saida:
            lst.append([])
        lst[saida].append({"node": para, "type": tipo, "index": 0})

    def cadeia(self, *nomes):
        for a, b in zip(nomes, nomes[1:]):
            self.liga(a, b)

    def codigo(self, nome, arquivo_ou_js, x, y):
        js = (COD / arquivo_ou_js).read_text(encoding="utf-8") if arquivo_ou_js.endswith(".js") else arquivo_ou_js
        return self.no(nome, "n8n-nodes-base.code", 2, {"jsCode": js.strip() + "\n"}, x, y)

    def portao(self, nome, condicao, x, y):
        return self.codigo(nome, "// Deixa passar só quando a condição for verdadeira\n"
                                 f"return ({condicao}) ? $input.all() : [];", x, y)

    def webhook(self, nome, caminho, x, y, responde_no_fim=False):
        modo = "responseNode" if responde_no_fim else "onReceived"
        return self.no(nome, "n8n-nodes-base.webhook", 2,
                       {"httpMethod": "POST", "path": caminho, "responseMode": modo, "options": {}},
                       x, y, webhookId=str(uuid.uuid4()))

    def http(self, nome, url, corpo, x, y, cred=CRED_SUPABASE, continua=False, sempre=False, lote_ms=None):
        p = {"method": "POST", "url": url, "authentication": "genericCredentialType",
             "genericAuthType": "httpHeaderAuth", "sendBody": True, "specifyBody": "json",
             "jsonBody": "={{ JSON.stringify(" + corpo + ") }}", "options": {}}
        if lote_ms:
            p["options"]["batching"] = {"batch": {"batchSize": 1, "batchInterval": lote_ms}}
        extra = {"credentials": cred}
        if continua:
            extra["onError"] = "continueRegularOutput"
        if sempre:
            extra["alwaysOutputData"] = True
        return self.no(nome, "n8n-nodes-base.httpRequest", 4.2, p, x, y, **extra)

    def rpc(self, nome, funcao, corpo, x, y, **kw):
        return self.http(nome, self.SUPA + "/rest/v1/rpc/" + funcao, corpo, x, y, **kw)

    def enviar(self, nome, x, y, lote_ms=None):
        """Manda o que vier em $json.url / $json.body pela Evolution (texto ou mídia)."""
        p = {"method": "POST", "url": "={{ $json.url }}", "authentication": "genericCredentialType",
             "genericAuthType": "httpHeaderAuth", "sendBody": True, "specifyBody": "json",
             "jsonBody": "={{ JSON.stringify($json.body) }}", "options": {}}
        if lote_ms:
            p["options"]["batching"] = {"batch": {"batchSize": 1, "batchInterval": lote_ms}}
        return self.no(nome, "n8n-nodes-base.httpRequest", 4.2, p, x, y,
                       credentials=CRED_EVOLUTION, onError="continueRegularOutput")

    def redis(self, nome, params, x, y, continua=False):
        extra = {"onError": "continueRegularOutput"} if continua else {}
        return self.no(nome, "n8n-nodes-base.redis", 1, params, x, y, credentials=CRED_REDIS, **extra)

    def redis_get(self, nome, chave, prop, x, y):
        return self.redis(nome, {"operation": "get", "propertyName": prop, "key": "=" + chave,
                                 "keyType": "string", "options": {}}, x, y)

    def redis_set(self, nome, chave, valor, ttl, x, y, continua=False):
        return self.redis(nome, {"operation": "set", "key": "=" + chave, "value": valor, "keyType": "string",
                                 "expire": True, "ttl": ttl}, x, y, continua=continua)

    def espera(self, nome, segundos, x, y):
        return self.no(nome, "n8n-nodes-base.wait", 1.1,
                       {"resume": "timeInterval", "amount": segundos, "unit": "seconds"},
                       x, y, webhookId=str(uuid.uuid4()))

    def nota(self, texto, x, y, w, h, cor=4):
        self.no("Nota " + str(len(self.nos)), "n8n-nodes-base.stickyNote", 1,
                {"content": texto, "width": w, "height": h, "color": cor}, x, y)

    # ---------------------------------------------------------------- IA
    def agente(self, nome, x, y, iteracoes=10):
        return self.no(nome, "@n8n/n8n-nodes-langchain.agent", 1.7, {
            "promptType": "define", "text": "={{ $json.userMessage }}",
            "options": {"systemMessage": "={{ $json.systemPrompt }}", "maxIterations": iteracoes,
                        "returnIntermediateSteps": True}},
            x, y, onError="continueRegularOutput")

    def modelo(self, nome, agente, x, y, temperatura=0.4):
        self.no(nome, "@n8n/n8n-nodes-langchain.lmChatOpenAi", 1.2, {
            "model": {"__rl": True, "mode": "list", "value": "gpt-4.1-mini", "cachedResultName": "gpt-4.1-mini"},
            "options": {"temperature": temperatura}}, x, y, credentials=CRED_OPENAI)
        self.liga(nome, agente, "ai_languageModel")

    def memoria(self, nome, agente, x, y, ttl, janela=20):
        self.no(nome, "@n8n/n8n-nodes-langchain.memoryRedisChat", 1.4, {
            "sessionIdType": "customKey", "sessionKey": "={{ $json.sessionId }}",
            "sessionTTL": ttl, "contextWindowLength": janela}, x, y, credentials=CRED_REDIS)
        self.liga(nome, agente, "ai_memory")

    def memoria_postgres(self, nome, agente, x, y, janela=20):
        """Memória guardada no Postgres (tabela n8n.bela_memoria, usuário bela_n8n)."""
        self.no(nome, "@n8n/n8n-nodes-langchain.memoryPostgresChat", 1.3, {
            "sessionIdType": "customKey", "sessionKey": "={{ $json.sessionId }}",
            "tableName": "bela_memoria", "contextWindowLength": janela}, x, y, credentials=CRED_POSTGRES)
        self.liga(nome, agente, "ai_memory")

    def ferramenta_rpc(self, nome, agente, funcao, desc, corpo, x, y):
        self.no(nome, "n8n-nodes-base.httpRequestTool", 4.2, {
            "toolDescription": desc, "method": "POST", "url": self.SUPA + "/rest/v1/rpc/" + funcao,
            "authentication": "genericCredentialType", "genericAuthType": "httpHeaderAuth",
            "sendBody": True, "specifyBody": "json", "jsonBody": "={{ JSON.stringify(" + corpo + ") }}",
            "options": {}}, x, y, credentials=CRED_SUPABASE)
        self.liga(nome, agente, "ai_tool")

    def ferramenta_js(self, nome, agente, desc, schema, js, x, y):
        self.no(nome, "@n8n/n8n-nodes-langchain.toolCode", 1.1, {
            "name": nome, "description": desc, "language": "javaScript", "jsCode": js,
            "specifyInputSchema": True, "schemaType": "manual",
            "inputSchema": json.dumps(schema, ensure_ascii=False, indent=2)}, x, y)
        self.liga(nome, agente, "ai_tool")

    # ---------------------------------------------------------------- saída
    def salvar(self, arquivo, settings=None):
        nomes = {n["name"] for n in self.nos}
        assert len(nomes) == len(self.nos), "nomes de nós repetidos"
        for de, tipos in self.conexoes.items():
            assert de in nomes, de
            for saidas in tipos.values():
                for lst in saidas:
                    for c in lst:
                        assert c["node"] in nomes, c["node"]
        fluxo = {"name": self.nome, "nodes": self.nos, "connections": self.conexoes,
                 "settings": {"executionOrder": "v1", "saveManualExecutions": True, **(settings or {})},
                 "pinData": {}}
        (AQUI / arquivo).write_text(json.dumps(fluxo, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"ok: {len(self.nos)} nós -> n8n/{arquivo}")
