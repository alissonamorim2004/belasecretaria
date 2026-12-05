# Bela

A secretária dos studios de beleza, no WhatsApp da profissional. Produto Nexla.

- **Front:** React + Vite + TypeScript + Tailwind v4 + PWA (`src/`)
- **Banco:** Supabase próprio da Bela (`supabase/migrations/`)
- **Atendimento:** fluxo n8n `n8n/bela-entrada.json` (veja [`n8n/README.md`](n8n/README.md))

## Rodar o painel

```bash
cp .env.example .env   # preencha a URL e a chave pública do projeto Supabase da Bela
npm install
npm run dev            # http://localhost:5180
npm run build          # tsc + build de produção em dist/
```

## Banco

Projeto Supabase exclusivo da Bela: `paoaebcxucoqbfhrytip`.

**Status:** já instalado (migrations 001 a 005, registradas em `supabase_migrations.schema_migrations`;
`config_sistema` com `supabase_url` e `trial_dias`).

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
| `…05_agente.sql` | Funções das ferramentas do agente no n8n (só service role): `bela_ver_horarios`, `bela_agente_remarcar`, `bela_agente_cancelar`, `bela_agente_confirmar`, `bela_agente_sinal_pago`. Conferem que o agendamento é da cliente que está falando |
| `…02_rpc.sql` | `bela_config`, `bela_horarios_livres`, `bela_agendar`, `bela_remarcar`, `bela_cancelar`, `bela_confirmar`, `bela_sinal_pago`, `bela_finalizar`, `bela_fechar_dia`, `bela_cliente_contexto`, lista de espera (`entrar`, `responder`, `vaga_oferecer`, `expirar`), `bela_resumo_dia`, `bela_numeros_mes`, `bela_registrar_mensagem`, `bela_meu_studio`, `bela_ativar` |

Regras de acesso das RPCs: chamada **sem usuário** (service role do n8n e das edge functions) acessa qualquer studio;
chamada **com usuário** só acessa o próprio studio (admin pode ler). Os helpers `bela__*` são internos.

Erros de negócio voltam como `{ "ok": false, "erro": "..." }`, por exemplo `horario_ocupado`, que vem com
`alternativas` (próximos 3 horários livres) para o agente oferecer na hora.

## Status por fase

- [x] **Fase 1:** migration, RLS, storage, RPCs, login, assistente (etapas 1 a 6 completas; 7 e 8 com marcador), agenda, clientes, início, lista de espera, ajustes
- [ ] Fase 2: edge functions da Evolution, `bela-teste`, chat "testar a Bela" (`bela-entrada` pronto no n8n)
- [ ] Fase 3: `bela-central` e rotinas
- [ ] Fase 4: retorno de manutenção e envio da lista de espera (as RPCs já existem)
- [ ] Fase 5: ícones PNG do PWA, `bela-ics`, `/admin`
