# n8n · Bela

| Fluxo | Para quê | Entrada |
| --- | --- | --- |
| `bela-entrada.json` | atende as clientes no WhatsApp de cada studio | webhook `/webhook/bela` (instâncias dos studios) |
| `bela-rotinas.json` | confirmação de véspera, reforço, sinal vencido, resumo das 7h, retorno de manutenção, lista de espera, fechar o dia | a cada 10 min + webhook `/webhook/bela-vaga-liberada` (do banco) |
| `bela-central.json` | a profissional conversa com a Bela na conversa **Você** do próprio WhatsApp (agenda, marcar, cancelar, bloquear, pausar) | webhook `/webhook/bela-central` (encaminhado pelo `bela-entrada`) |
| `bela-zuptos.json` | a Zuptos avisa venda/assinatura: ativa, pausa ou cancela a profissional pelo e-mail da compra | webhook `/webhook/bela-zuptos?t=<ZUPTOS_SECRET>` (cadastrado na Zuptos) |
| `bela-teste.json` | o "Testar a Bela" do painel (nada é gravado) | webhook `/webhook/bela-teste` (edge function `bela-testar`) |

**Não existe número central.** Uma Evolution só, uma instância por studio (criada quando a profissional conecta o
WhatsApp no painel; o nome fica em `studios.evolution_instance`). Todas as instâncias mandam `MESSAGES_UPSERT`
para `/webhook/bela`, e cada mensagem é separada pela instância. Tudo o que a Bela manda, para clientes ou para
a profissional, sai pela instância do próprio studio. Para falar com a profissional, a Bela escreve na conversa
dela com ela mesma (**Você**, no WhatsApp); é ali também que ela manda pedidos para a Bela.

## Colocar tudo no ar (ordem)

1. **Banco:** aplique `supabase/migrations/20261205000001_rotinas_central.sql` e `20261205000002_whatsapp.sql`
   (SQL Editor → *Run*, nessa ordem) e grave:
   ```sql
   insert into config_sistema (chave, valor) values
     ('n8n_url', 'https://SEU-N8N'),            -- sem barra no final
     ('webhook_secret', 'UMA-SENHA-LONGA')       -- a mesma senha vai no CONFIG dos fluxos
   on conflict (chave) do update set valor = excluded.valor;
   ```
2. **Credenciais no n8n** (tabela abaixo), com os nomes exatos.
3. **Instâncias:** quem cria é o painel (etapa 7, edge function `bela-whatsapp`), já com o webhook
   `…/webhook/bela?t=<webhook_secret>` e os eventos `MESSAGES_UPSERT` e `CONNECTION_UPDATE`. Instância criada na mão:
   configure esse webhook nela.
4. **Importe os 4 JSON** e edite o bloco CONFIG de cada um (o `WEBHOOK_SECRET` é sempre o mesmo do banco):
   - `bela-entrada` → nó *Normalizar*: `EVOLUTION_URL`, `N8N_URL`, `WEBHOOK_SECRET`, `WEBHOOK_TOKEN` (= o mesmo
     `webhook_secret`, ou vazio: as instâncias do painel já chamam com `?t=<webhook_secret>`).
   - `bela-rotinas` → nó *Config*: `EVOLUTION_URL`, `WEBHOOK_SECRET`.
   - `bela-central` → nó *Normalizar central*: `EVOLUTION_URL`, `WEBHOOK_SECRET`.
   - `bela-teste` → nó *Normalizar*: `WEBHOOK_SECRET`.
5. **Edge functions:**
   ```bash
   supabase secrets set EVOLUTION_URL=https://SUA-EVOLUTION EVOLUTION_API_KEY=CHAVE_GLOBAL_DA_EVOLUTION
   supabase functions deploy bela-whatsapp   # conectar o WhatsApp pelo painel (etapa 7 e Ajustes → WhatsApp)
   supabase functions deploy bela-testar     # chat "Testar a Bela" (etapa 8)
   ```
6. **Ative** os 4 workflows (toggle *Active*).
7. **Teste** (veja "Testar tudo", no fim).

## Conectar o WhatsApp pelo painel (edge function `bela-whatsapp`)

Na etapa 7 (e em Ajustes → WhatsApp) a profissional escolhe **Neste celular** (código de pareamento de 8 letras,
colado em WhatsApp → Aparelhos conectados → Conectar com número de telefone) ou **No computador** (QR code).
A função:

1. cria a instância `bela_<slug>` na Evolution com uma chave própria (guardada em `studio_segredos`, que o painel
   não lê) e grava o nome em `studios.evolution_instance`;
2. aplica o webhook `…/webhook/bela?t=<webhook_secret>` com `MESSAGES_UPSERT` e `CONNECTION_UPDATE`;
3. devolve o código ou o QR; o painel confere a cada 4 s e, quando conecta, grava o número em
   `studios.telefone_whatsapp` e o status `conectado`.

Depois disso, toda mensagem passa por duas checagens: o `?t=` do webhook e a chave da instância (`apikey` do
payload da Evolution) igual à guardada para aquele studio, tanto no atendimento quanto na conversa "Você" com a
Bela. Instância criada na mão, sem chave guardada, continua funcionando (a segunda checagem só vale quando há
chave). O evento `connection.update` mantém o status do painel em dia (aviso "WhatsApp desconectado" no Início).

> Evolution 2.4.0 (ainda em pré-lançamento) passa a exigir ativação de licença: sem ela, a API responde 503
> `LICENSE_REQUIRED` e o painel mostra "aguardando ativação". Na 2.3.x isso não existe.

## `bela-entrada.json`: atendimento das clientes

Um fluxo só para todos os studios. Cada mensagem que chega na Evolution vem para cá. O fluxo descobre o studio
pela instância (`bela_config`), lê a config do Supabase na hora e responde como a Bela.

```
Webhook → Normalizar ─┬─ ela escreveu para ela mesma (conversa "Você") → encaminha para o bela-central
                      ├─ ela respondeu uma cliente pelo celular (fromMe) → pausa a Bela 12 h naquela conversa
                      └─ mensagem da cliente → config do studio → pausada? → áudio vira texto
                         → espera 8 s juntando mensagens seguidas → contexto da cliente
                         → (foto + sinal pendente: lê o comprovante, salva e marca o sinal como pago)
                         → agente (OpenAI + memória no Postgres + ferramentas no Supabase)
                         → balões e fotos para a cliente + avisos para a profissional (na conversa "Você" dela)
```

### 1. Credenciais (crie com estes nomes antes de importar: o n8n liga sozinho)

| Nome | Tipo | Valor |
| --- | --- | --- |
| `Bela · Supabase (secret)` | Header Auth | Name `apikey`, Value = chave **secret** do projeto (`sb_secret_…`, Settings → API Keys) |
| `Bela · Evolution` | Header Auth | Name `apikey`, Value = API key global da Evolution |
| `Bela · OpenAI` | OpenAI | sua chave da OpenAI |
| `Bela · Redis` | Redis | host, porta, senha do Redis |
| `Bela · Postgres (memória)` | Postgres | host do pooler (`aws-1-us-east-2.pooler.supabase.com`), porta `5432`, database `postgres`, usuário `bela_n8n.paoaebcxucoqbfhrytip`, a senha que você definiu, SSL ligado |

A chave secret do Supabase ignora o RLS. Ela fica só no n8n, nunca no painel.

**Memória no Postgres.** A memória das conversas (entrada e central) fica na tabela `n8n.bela_memoria`
(migration `20261205000003`). O schema `n8n` não aparece na API do painel, e o usuário `bela_n8n` só mexe nele.
Depois da migration, defina a senha: `alter role bela_n8n password '...';` (não vai para o git).
Para apagar a conversa de uma cliente (LGPD): `select bela_apagar_memoria('<studio>', '<telefone>');` (sem telefone: o studio todo).

### 2. Importar

Abra o n8n → novo workflow → cole o conteúdo de `bela-entrada.json` no canvas (Ctrl+V), ou use
*Import from File*. Se algum nó ficar com a credencial em vermelho, escolha a credencial certa nele.

### 3. CONFIG

No nó **Normalizar**, edite o bloco do topo:

- `EVOLUTION_URL`: endereço da sua Evolution, sem barra no final.
- `N8N_URL`: endereço do n8n, sem barra (para onde vai a conversa "Você" da profissional: `/webhook/bela-central`).
- `WEBHOOK_SECRET`: o mesmo de `config_sistema.webhook_secret`; protege o `/webhook/bela-central`.
- `WEBHOOK_TOKEN` (recomendado): uma senha qualquer. A URL do webhook na Evolution passa a ser `…/webhook/bela?t=SENHA`.
- `SO_ESTES_NUMEROS`: para testar sem responder clientes de verdade, ponha seu número aqui (ex.: `['5569999990000']`).
  Vazio = a Bela responde todo mundo.

### 4. Webhook na Evolution

Em cada instância de studio, configure (o painel faz isso quando cria a instância):

- URL: `https://SEU-N8N/webhook/bela` (com `?t=SENHA` se usou o token)
- Eventos: `MESSAGES_UPSERT` e `CONNECTION_UPDATE`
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

- **Toda mensagem enviada pela instância de um studio** (os 3 fluxos já fazem) precisa gravar no Redis `SET bela:sent:<key.id da resposta da Evolution> 1 EX 600`. Sem isso, a Bela
  acha que foi a profissional que respondeu e fica 12 h calada com aquela cliente.
- **Toda mensagem para a profissional** termina com o caractere invisível `\u2063`. A entrada ignora o que tem essa
  marca na conversa "Você"; sem ela (e sem o `bela:sent`), a Bela leria os próprios avisos como pedidos e entraria em loop.
- A Bela nunca dispara mensagem em massa. Este fluxo só responde quem escreveu.

### Chaves no Redis

| Chave | Para quê | Validade |
| --- | --- | --- |
| `bela:pausa:<instância>:<telefone>` | a profissional respondeu pelo celular | 12 h |
| `bela:sent:<id>` | mensagem que a própria Bela mandou | 10 min |
| `bela:buf:` / `bela:last:<instância>:<telefone>` | junta mensagens seguidas | até processar / 2 min |
| `bela:mem:teste:<studio>:<sessão>` | chat "Testar a Bela" (as conversas reais ficam no Postgres) | 1 hora |

Para tirar a pausa de uma conversa na mão: `DEL bela:pausa:<instância>:<telefone>`.

## `bela-rotinas.json`: o que a Bela faz sozinha

Roda a cada 10 min. Quem decide o que sai é o banco (`bela_rotina_coletar`), que **marca cada item antes de
devolver**: se duas execuções se cruzarem, nenhuma mensagem sai duas vezes. Horários no fuso de cada studio:

| Quando | O quê | Para quem |
| --- | --- | --- |
| 7h–9h | resumo do dia (só se tiver horário) | profissional, na conversa "Você" |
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

### Confirmação por enquete

Confirmação de véspera e reforço saem como **enquete do WhatsApp** (`/message/sendPoll`) com duas opções:
**✅ Confirmar** e **❌ Cancelar**. O id da enquete fica em `envios.msg_id`.

Quando a cliente toca numa opção, a Evolution manda o voto no `messages.upsert` (`pollUpdateMessage`). O
*Normalizar* do `bela-entrada` separa o voto (`evento: 'voto'`) e o ramo **É voto na enquete?** chama
`bela_enquete_voto`, que muda o horário na hora (confirmado, ou cancelado com a vaga liberada para a lista de
espera), sem passar pelo agente nem pela pausa da conversa. Depois *Responder voto* manda uma resposta curta para
a cliente e, se ela cancelou, avisa a profissional na conversa "Você". Com a Bela pausada no painel, a agenda muda,
mas a cliente não recebe resposta.

Precisa de uma Evolution v2 que abra o voto (o nome da opção vem em `pollUpdateMessage.vote.selectedOptions`).
Se a sua não abrir, o voto chega sem nome e é ignorado: o horário fica como estava. Teste com o seu número antes.
Se a cliente escrever em vez de votar ("confirmo", "1"), o agente confirma com `confirmar_presenca`.

## `bela-central.json`: a profissional fala com a Bela

A profissional manda mensagem (texto ou áudio) para ela mesma, na conversa **Você** do WhatsApp conectado no
studio. A entrada reconhece (o número da conversa é o dono da instância, com ou sem o 9) e encaminha para cá com
`x-bela-secret`. O studio vem da instância (`bela_config`). A Bela:

- mostra a agenda ("o que eu tenho amanhã?") e os horários livres;
- marca, remarca e cancela (cancelar, bloquear e pausar só depois do "sim" dela);
- registra se a cliente veio ou faltou, bloqueia e desbloqueia períodos ("bloqueia sexta à tarde");
- mostra a lista de espera e os números do mês;
- pausa ou liga a Bela: `#pausar` e `#voltar` funcionam direto, sem passar pela IA;
- avisa UMA cliente quando a profissional pede (pelo WhatsApp do studio, gravando `bela:sent`).

As respostas voltam na mesma conversa, pela instância do studio. Memória: `bela:central:<studio>` (7 dias).

Atenção: o WhatsApp não toca notificação para mensagem na conversa "Você". Os avisos e o resumo chegam, mas em
silêncio; vale fixar essa conversa no topo.

## `bela-teste.json` + edge function `bela-testar`

O chat da etapa 8 do painel. A edge function confere o login, acha o studio da usuária, limita a 30 mensagens
a cada 10 min e chama `/webhook/bela-teste` com `x-bela-secret`. O fluxo usa **o mesmo prompt** do atendimento
(`codigo/montar_prompt.js`) e a agenda real para ver horários; marcar, cancelar etc. são simulados e aparecem no
chat como "A Bela marcaria o horário (no teste nada é gravado)". Memória: 1 hora por sessão ("Recomeçar" abre outra).

## Testar tudo

1. **Entrada:** `SO_ESTES_NUMEROS = ['SEU_NUMERO']`, mande "oi, quero marcar" para o WhatsApp do studio de teste.
2. **Central:** no celular conectado ao studio, abra a conversa com você mesma ("Você") e mande "o que eu tenho
   amanhã?"; depois `#pausar` e `#voltar`. A resposta da Bela aparece ali e não pode gerar outra resposta.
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

## `bela-zuptos.json`: assinaturas pagas

1. Banco: aplique `supabase/migrations/20261208000001_assinaturas.sql` (cria `assinaturas`, `assinatura_eventos`,
   o status `vencido` e o pg_cron que vence os testes a cada 15 min).
2. Importe `bela-zuptos.json`; no nó *Ler evento* preencha `ZUPTOS_SECRET` (segredo só deste fluxo, guardado no `.env` local como
   `ZUPTOS_WEBHOOK_SECRET`; não é o `webhook_secret` dos outros) e, se quiser,
   `PRODUTO` (id ou nome do produto da Bela na Zuptos). Ative.
3. Na Zuptos, cadastre o webhook com todos os eventos de venda e assinatura do produto:
   `https://n8n.nexladesenvolvimento.com.br/webhook/bela-zuptos?t=<ZUPTOS_SECRET>`
4. Mande um evento de teste e confira em `assinatura_eventos` (coluna `acao`). Se vier `ignorado_desconhecido` ou
   `sem_email`, o corpo original está em `bruto`: ajuste os nomes em `codigo/zuptos_ler.js` e rode `python gerar_zuptos.py`.

| Evento da Zuptos | Assinatura | Studio da dona do e-mail |
| --- | --- | --- |
| aprovada (compra ou renovação) | `ativa` | `teste`/`vencido`/`pausado`/`cancelado` → `ativo`; `configurando` → `ativo` ao clicar em Ativar |
| recusada / atrasada | `atrasada` | `ativo` → `pausado` |
| cancelada, reembolsada, chargeback | encerrada | → `cancelado` |

Quem cria conta sem pagar ganha o teste (`trial_dias`); no fim dele o studio vira `vencido` e a Bela para.
A compradora precisa usar no painel o mesmo e-mail da compra.
