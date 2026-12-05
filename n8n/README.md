# n8n · Bela

## `bela-entrada.json`: atendimento das clientes

Um fluxo só para todos os studios. Cada mensagem que chega na Evolution vem para cá. O fluxo descobre o studio
pela instância (`bela_config`), lê a config do Supabase na hora e responde como a Bela.

```
Webhook → Normalizar ─┬─ mensagem da profissional (fromMe) → pausa a Bela 12 h naquela conversa
                      └─ mensagem da cliente → config do studio → pausada? → áudio vira texto
                         → espera 8 s juntando mensagens seguidas → contexto da cliente
                         → (foto + sinal pendente: lê o comprovante, salva e marca o sinal como pago)
                         → agente (OpenAI + memória Redis + ferramentas no Supabase)
                         → balões e fotos para a cliente + avisos para a profissional pelo bela_central
```

### 1. Credenciais (crie com estes nomes antes de importar: o n8n liga sozinho)

| Nome | Tipo | Valor |
| --- | --- | --- |
| `Bela · Supabase (secret)` | Header Auth | Name `apikey`, Value = chave **secret** do projeto (`sb_secret_…`, Settings → API Keys) |
| `Bela · Evolution` | Header Auth | Name `apikey`, Value = API key global da Evolution |
| `Bela · OpenAI` | OpenAI | sua chave da OpenAI |
| `Bela · Redis` | Redis | host, porta, senha do Redis |

A chave secret do Supabase ignora o RLS. Ela fica só no n8n, nunca no painel.

### 2. Importar

Abra o n8n → novo workflow → cole o conteúdo de `bela-entrada.json` no canvas (Ctrl+V), ou use
*Import from File*. Se algum nó ficar com a credencial em vermelho, escolha a credencial certa nele.

### 3. CONFIG

No nó **Normalizar**, edite o bloco do topo:

- `EVOLUTION_URL`: endereço da sua Evolution, sem barra no final.
- `CENTRAL_NUMERO`: número do `bela_central` (só dígitos, com 55). Mensagens dele não são atendidas.
- `WEBHOOK_TOKEN` (recomendado): uma senha qualquer. A URL do webhook na Evolution passa a ser `…/webhook/bela?t=SENHA`.
- `SO_ESTES_NUMEROS`: para testar sem responder clientes de verdade, ponha seu número aqui (ex.: `['5569999990000']`).
  Vazio = a Bela responde todo mundo.

### 4. Webhook na Evolution

Em cada instância de studio (`bela_<slug>`), configure:

- URL: `https://SEU-N8N/webhook/bela` (com `?t=SENHA` se usou o token)
- Evento: `MESSAGES_UPSERT`
- *Webhook by events*: desligado

### 5. Testar

1. No SQL Editor do Supabase, ligue um studio de teste à instância:
   ```sql
   update studios set evolution_instance = 'bela_teste', telefone_whatsapp = '5569XXXXXXXXX'
   where slug = '<slug-do-seu-studio>';
   ```
   O studio precisa estar ativo: no painel, termine o assistente e toque em **Ativar a Bela** (status `teste` = 7 dias grátis).
2. Ative o workflow (toggle *Active*). Antes disso, a URL é `/webhook-test/bela` e só funciona com *Listen for test event*.
3. De outro celular, mande "oi, quero marcar" para o WhatsApp conectado na instância.
4. Em *Executions* você vê cada passo. A agenda do painel mostra o horário marcado pela Bela.

### Regras que outros fluxos precisam seguir

- **Toda mensagem enviada pela instância de um studio** (confirmação de véspera, retorno de manutenção, lista de
  espera) precisa gravar no Redis `SET bela:sent:<key.id da resposta da Evolution> 1 EX 600`. Sem isso, a Bela
  acha que foi a profissional que respondeu e fica 12 h calada com aquela cliente.
- A Bela nunca dispara mensagem em massa. Este fluxo só responde quem escreveu.

### Chaves no Redis

| Chave | Para quê | Validade |
| --- | --- | --- |
| `bela:pausa:<instância>:<telefone>` | a profissional respondeu pelo celular | 12 h |
| `bela:sent:<id>` | mensagem que a própria Bela mandou | 10 min |
| `bela:buf:` / `bela:last:<instância>:<telefone>` | junta mensagens seguidas | até processar / 2 min |
| `bela:mem:<instância>:<telefone>` | memória da conversa (últimas 20 mensagens) | 30 dias |

Para tirar a pausa de uma conversa na mão: `DEL bela:pausa:<instância>:<telefone>`.

### Mudar o fluxo

Não edite o JSON. Os códigos dos nós ficam em `codigo/*.js` e a montagem em `gerar.py`:

```bash
python n8n/gerar.py   # regera bela-entrada.json
```

Depois, no n8n, apague o workflow antigo (ou os nós) e cole o novo. As credenciais continuam ligadas pelo nome.

### Requisitos

n8n 1.80 ou mais novo (nós AI Agent 1.7, HTTP Request Tool e Code Tool) e Evolution API v2.
