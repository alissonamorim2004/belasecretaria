# Bela

A secretária dos studios de beleza, no WhatsApp da profissional. Produto Nexla.

- **Front:** React + Vite + TypeScript + Tailwind v4 + PWA (`src/`)
- **Banco:** Supabase próprio da Bela (`supabase/migrations/`)
- **Página de vendas:** estática em [`public/vendas/`](public/vendas/index.html), no ar em `/vendas` (veja abaixo)
- **n8n:** `bela-entrada` (clientes), `bela-rotinas` (confirmações, retorno, lista de espera, resumo), `bela-central`
  (a profissional fala com a Bela) e `bela-teste` ("Testar a Bela" do painel). Veja [`n8n/README.md`](n8n/README.md)
- **Edge functions:** `bela-whatsapp` (conectar o WhatsApp pelo painel) e `bela-testar` (chat de teste)

## Rodar o painel

```bash
cp .env.example .env   # preencha a URL e a chave pública do projeto Supabase da Bela
npm install
npm run dev            # http://localhost:5180
npm run build          # tsc + build de produção em dist/
```

## Página de vendas

`public/vendas/index.html` é uma página estática em um arquivo só (sem React e sem imagens), publicada junto com o
painel em **https://belasecretaria.vercel.app/vendas**. O PWA não toma esse endereço (`navigateFallbackDenylist` e
`globIgnores` no `vite.config.ts`), e o `vercel.json` faz `/vendas` (sem barra) abrir a página.

Os botões de compra estão desativados (`aria-disabled`, sem `href`), com o aviso de que o checkout será ligado em
breve. Para ligar o checkout da **Zuptos**, troque nos 4 botões (`.cta` e `.bar .btn`) por `href="<link>"` e tire
`cursor:not-allowed` do CSS e as linhas `.cta-aviso`.

Ver no computador: `npm run dev` e abrir http://localhost:5180/vendas/

## Banco

Projeto Supabase exclusivo da Bela: `paoaebcxucoqbfhrytip`.

**Status:** aplicadas até `20261205000003_memoria_postgres`. `20261208000001_assinaturas.sql` aplicada pelo SQL Editor. **Falta aplicar `20261209000001_enquete_cancelados.sql`** (cancelamentos do mês e confirmação por enquete; SQL Editor → *Run*). As anteriores estão registradas em `supabase_migrations.schema_migrations`). `config_sistema` tem `supabase_url`, `trial_dias`, `n8n_url` e `webhook_secret`.

Para instalar num projeto novo e vazio: cole [`supabase/bela_instalar.sql`](supabase/bela_instalar.sql) no
SQL Editor e clique em *Run*. Novas mudanças de banco: um arquivo novo em `supabase/migrations/`, aplicado com
`supabase link --project-ref paoaebcxucoqbfhrytip && supabase db push`.

> Projetos Supabase novos não liberam tabelas para a API automaticamente. Toda tabela nova precisa de
> `grant` explícito para `authenticated`/`service_role` (veja a migration 004), além das policies de RLS.

Quando o n8n estiver pronto:

```sql
insert into config_sistema (chave, valor) values
  ('n8n_url',        'https://<n8n-da-nexla>'),
  ('webhook_secret', '<segredo-compartilhado-com-o-n8n>');

-- admins da Nexla (rota /admin, Fase 5)
insert into admins (user_id) select id from auth.users where email = '<email>';
```

**Auth (Authentication → URL Configuration):** *Site URL* = `http://localhost:5180` (depois, a URL de produção) e
a mesma em *Redirect URLs*. Para "Entrar com Google", ative o provedor com os escopos básicos.

## O que tem no banco

| Migration | Conteúdo |
| --- | --- |
| `…01_schema.sql` | Tabelas, índices, RLS, trigger que protege `status/plano/trial_ate/whatsapp`, `config_versao` automático, buckets `bela-fotos` (público) e `bela-comprovantes` (privado) |
| `…03_endurecer.sql` / `…04_permissoes.sql` | `search_path` fixo, funções só do servidor fora do painel, `grant`s explícitos nas tabelas |
| `…20261205000001_rotinas_central.sql` | Rotinas e conversa da profissional com a Bela (só service role): `bela_rotina_coletar` (separa e já marca o que vai sair, sem duplicar entre execuções), `bela_rotina_vaga`, `bela_envio_registrar`, `bela_central_agenda/cancelar/remarcar/finalizar/desbloquear/pausar`, `bela_bloquear`, `bela_lista_espera_ver`; coluna `envios.texto`; `bela_cliente_contexto` passa a trazer `mensagens_bela` |
| `…20261205000002_whatsapp.sql` | `studio_segredos` (chave de cada instância da Evolution, só servidor), `bela_config` devolve a chave para o n8n conferir, `bela_evolution_status` (evento de conexão) |
| `…05_agente.sql` | Funções das ferramentas do agente no n8n (só service role): `bela_ver_horarios`, `bela_agente_remarcar`, `bela_agente_cancelar`, `bela_agente_confirmar`, `bela_agente_sinal_pago`. Conferem que o agendamento é da cliente que está falando |
| `…02_rpc.sql` | `bela_config`, `bela_horarios_livres`, `bela_agendar`, `bela_remarcar`, `bela_cancelar`, `bela_confirmar`, `bela_sinal_pago`, `bela_finalizar`, `bela_fechar_dia`, `bela_cliente_contexto`, lista de espera (`entrar`, `responder`, `vaga_oferecer`, `expirar`), `bela_resumo_dia`, `bela_numeros_mes`, `bela_registrar_mensagem`, `bela_meu_studio`, `bela_ativar` |

Regras de acesso das RPCs: chamada **sem usuário** (service role do n8n e das edge functions) acessa qualquer studio;
chamada **com usuário** só acessa o próprio studio (admin pode ler). Os helpers `bela__*` são internos.

Erros de negócio voltam como `{ "ok": false, "erro": "..." }`, por exemplo `horario_ocupado`, que vem com
`alternativas` (próximos 3 horários livres) para o agente oferecer na hora.

## Status por fase

- [x] **Fase 1:** migration, RLS, storage, RPCs, login, assistente (etapas 1 a 6 completas; 7 e 8 com marcador), agenda, clientes, início, lista de espera, ajustes
- [x] Fase 2: `bela-whatsapp` (conectar por código de pareamento ou QR, etapa 7 e Ajustes), `bela-entrada`,
  `bela-teste`, `bela-testar` e o chat "Testar a Bela" (etapa 8)
- [x] Fase 3: `bela-central` e `bela-rotinas` (confirmação de véspera, reforço, sinal vencido, resumo das 7h, fechar o dia)
- [x] Fase 4: retorno de manutenção e envio da lista de espera (dentro de `bela-rotinas`)
- [ ] Fase 5: ícones PNG do PWA, `bela-ics`, `/admin`
