# n8n · Bela

| Fluxo | Para quê | Entrada |
| --- | --- | --- |
| `bela-entrada.json` | atende as clientes no WhatsApp de cada studio | webhook `/webhook/bela` (instâncias dos studios) |
| `bela-rotinas.json` | confirmação de véspera, reforço, sinal vencido, resumo das 7h, retorno de manutenção, lista de espera, fechar o dia | a cada 10 min + webhook `/webhook/bela-vaga-liberada` (do banco) |
| `bela-central.json` | a profissional conversa com a Bela pelo número central (agenda, marcar, cancelar, bloquear, pausar) | webhook `/webhook/bela-central` (instância `bela_central`) |
| `bela-teste.json` | o "Testar a Bela" do painel (nada é gravado) | webhook `/webhook/bela-teste` (edge function `bela-testar`) |

## Colocar tudo no ar (ordem)

1. **Banco:** aplique `supabase/migrations/20261205000001_rotinas_central.sql` (SQL Editor → *Run*) e grave:
   ```sql
   insert into config_sistema (chave, valor) values
     ('n8n_url', 'https://SEU-N8N'),            -- sem barra no final
     ('webhook_secret', 'UMA-SENHA-LONGA')       -- a mesma senha vai no CONFIG dos fluxos
   on conflict (chave) do update set valor = excluded.valor;
   ```
2. **Credenciais no n8n** (tabela abaixo), com os nomes exatos.
3. **Instância central:** crie na Evolution a instância `bela_central` com o chip da Bela e conecte.
   Webhook dela: `https://SEU-N8N/webhook/bela-central`, evento `MESSAGES_UPSERT`.
4. **Importe os 4 JSON** e edite o bloco CONFIG de cada um:
   - `bela-entrada` → nó *Normalizar*: `EVOLUTION_URL`, **`CENTRAL_NUMERO` (obrigatório: sem ele o fluxo para com erro,
     de propósito, para não entrar em loop com os avisos)**, `WEBHOOK_TOKEN`.
   - `bela-rotinas` → nó *Config*: `EVOLUTION_URL`, `WEBHOOK_SECRET`.
   - `bela-central` → nó *Normalizar central*: `EVOLUTION_URL`, `WEBHOOK_TOKEN` (opcional).
   - `bela-teste` → nó *Normalizar*: `WEBHOOK_SECRET`.
5. **Edge function:** `supabase functions deploy bela-testar` (usa as variáveis padrão do Supabase; não precisa de segredo novo).
6. **Ative** os 4 workflows (toggle *Active*).
7. **Teste** (veja "Testar tudo", no fim).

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
- `CENTRAL_NUMERO` (**obrigatório**): número do `bela_central` (só dígitos, com 55). Mensagens dele não são atendidas.
  Vazio = o fluxo para com erro em toda mensagem (melhor parado do que a Bela respondendo os próprios avisos).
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

- **Toda mensagem enviada pela instância de um studio** (as rotinas e o `avisar_cliente` da central já fazem) precisa gravar no Redis `SET bela:sent:<key.id da resposta da Evolution> 1 EX 600`. Sem isso, a Bela
  acha que foi a profissional que respondeu e fica 12 h calada com aquela cliente.
- A Bela nunca dispara mensagem em massa. Este fluxo só responde quem escreveu.

### Chaves no Redis

| Chave | Para quê | Validade |
| --- | --- | --- |
| `bela:pausa:<instância>:<telefone>` | a profissional respondeu pelo celular | 12 h |
| `bela:sent:<id>` | mensagem que a própria Bela mandou | 10 min |
| `bela:buf:` / `bela:last:<instância>:<telefone>` | junta mensagens seguidas | até processar / 2 min |
| `bela:mem:<instância>:<telefone>` | memória da conversa (últimas 20 mensagens) | 30 dias |
| `bela:central:<studio>` | memória da conversa da profissional com a central | 7 dias |
| `bela:central:desconhecido:<telefone>` | já respondeu um número que não é de studio | 30 dias |
| `bela:mem:teste:<studio>:<sessão>` | chat "Testar a Bela" | 1 hora |

Para tirar a pausa de uma conversa na mão: `DEL bela:pausa:<instância>:<telefone>`.

## `bela-rotinas.json`: o que a Bela faz sozinha

Roda a cada 10 min. Quem decide o que sai é o banco (`bela_rotina_coletar`), que **marca cada item antes de
devolver**: se duas execuções se cruzarem, nenhuma mensagem sai duas vezes. Horários no fuso de cada studio:

| Quando | O quê | Para quem |
| --- | --- | --- |
| 7h–9h | resumo do dia (só se tiver horário) | profissional, pelo central |
| 9h–11h | reforço: horário de hoje depois do meio-dia, sem resposta à confirmação | cliente |
| 10h–19h | retorno de manutenção (plano Completa): 2 horários livres, uma vez por ciclo | cliente |
| 18h–20h | confirmação de véspera (quem marcou nas últimas 12 h não recebe) | cliente |
| sempre | sinal vencido: libera o horário, avisa a cliente e a profissional, oferece a vaga para a lista | cliente + profissional |
| sempre | lista de espera: vaga liberada ou oferta sem resposta em 15 min → próxima da fila | cliente |
| 21h | fecha o dia (o que passou sem marcação vira concluído e agenda a manutenção) | — |

Freios contra bloqueio do WhatsApp: mensagens para clientes só das 8h às 20h, no máximo 30 por studio por dia e
10 por rodada; uma por vez, intercalando os números, e cada número manda no máximo 1 mensagem a cada 40–90 s; o
texto varia. Cada envio grava `bela:sent:<id>` no Redis (a Bela não se pausa achando que foi a profissional) e
fica em `envios` com o texto, que entra no contexto da cliente quando ela responder. Envio com erro volta para a
fila (até 2 tentativas por dia).

## `bela-central.json`: a profissional fala com a Bela

A profissional manda mensagem (texto ou áudio) para o número central, do WhatsApp cadastrado no studio
(`studios.telefone_whatsapp`; aceita com e sem o 9). A Bela:

- mostra a agenda ("o que eu tenho amanhã?") e os horários livres;
- marca, remarca e cancela (cancelar, bloquear e pausar só depois do "sim" dela);
- registra se a cliente veio ou faltou, bloqueia e desbloqueia períodos ("bloqueia sexta à tarde");
- mostra a lista de espera e os números do mês;
- pausa ou liga a Bela: `#pausar` e `#voltar` funcionam direto, sem passar pela IA;
- avisa UMA cliente quando a profissional pede (pelo WhatsApp do studio, gravando `bela:sent`).

Número que não é de nenhum studio recebe uma resposta educada, uma vez por mês, e mais nada. Este número nunca
prospecta. Memória: `bela:central:<studio>` (7 dias).

## `bela-teste.json` + edge function `bela-testar`

O chat da etapa 8 do painel. A edge function confere o login, acha o studio da usuária, limita a 30 mensagens
a cada 10 min e chama `/webhook/bela-teste` com `x-bela-secret`. O fluxo usa **o mesmo prompt** do atendimento
(`codigo/montar_prompt.js`) e a agenda real para ver horários; marcar, cancelar etc. são simulados e aparecem no
chat como "A Bela marcaria o horário (no teste nada é gravado)". Memória: 1 hora por sessão ("Recomeçar" abre outra).

## Testar tudo

1. **Entrada:** `SO_ESTES_NUMEROS = ['SEU_NUMERO']`, mande "oi, quero marcar" para o WhatsApp do studio de teste.
2. **Central:** do celular cadastrado no studio, mande "o que eu tenho amanhã?" para o número central; depois `#pausar`
   e `#voltar`. De outro número, mande "oi": deve vir a resposta educada (só uma vez).
3. **Rotinas** (num studio de teste, com o seu número como cliente):
   ```sql
   -- confirmação: um horário amanhã, criado "ontem"; rode o fluxo entre 18h e 20h (ou clique em Execute workflow)
   update agendamentos set created_at = now() - interval '1 day' where id = '<id>';
   -- retorno: uma cliente com manutenção para amanhã e sem horário marcado (entre 10h e 19h)
   update clientes set proxima_manutencao = current_date + 1, retorno_enviado_em = null where id = '<id>';
   -- ver o que saiu
   select tipo, status, erro, texto, created_at from envios order by created_at desc limit 20;
   ```
   Para ver o que sairia sem mandar nada: `select bela_rotina_coletar();` **marca os itens como enviados**; use só
   num studio de teste.
4. **Teste do painel:** etapa 8 do assistente → "Oi! Quanto é o alongamento?".

### Mudar o fluxo

Não edite o JSON. Os códigos dos nós ficam em `codigo/*.js` e a montagem em `gerar.py`:

```bash
cd n8n
python gerar.py          # bela-entrada.json
python gerar_rotinas.py  # bela-rotinas.json
python gerar_central.py  # bela-central.json
python gerar_teste.py    # bela-teste.json (usa o mesmo montar_prompt.js da entrada)
```

Depois, no n8n, apague o workflow antigo (ou os nós) e cole o novo. As credenciais continuam ligadas pelo nome.

### Requisitos

n8n 1.80 ou mais novo (nós AI Agent 1.7, HTTP Request Tool e Code Tool) e Evolution API v2.
