-- ============================================================
-- Bela: instalação completa do banco (projeto Supabase exclusivo da Bela)
-- Para um projeto NOVO e vazio. Cole no SQL Editor e clique em Run (uma vez só).
-- Gerado a partir de supabase/migrations/ (001 schema, 002 rpc, 003 endurecer, 004 permissoes, 005 agente,
-- 006 rotinas e central, 007 whatsapp).
-- ============================================================

-- >>>>> supabase/migrations/20261204000001_schema.sql
-- =====================================================================
-- Bela — schema inicial (tabelas, índices, RLS, triggers, storage)
-- Fuso padrão: America/Porto_Velho (UTC-4). Tudo em timestamptz.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;
create extension if not exists btree_gist with schema extensions;

-- ---------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------

-- Studios (1 por profissional)
create table public.studios (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references auth.users(id) on delete cascade,
  slug text unique not null,                       -- usado no nome da instância
  nome_studio text not null,
  nome_profissional text not null,
  telefone_whatsapp text,                          -- E.164 sem "+", ex: 5569999990000
  endereco text,
  referencia text,
  timezone text not null default 'America/Porto_Velho',
  -- jeito de falar
  apresentacao text not null default 'bela' check (apresentacao in ('bela','tom_dela')),
  usa_emoji boolean not null default true,
  chama_de_amor boolean not null default false,
  jeito_de_falar text,
  -- regras
  intervalo_entre_min int not null default 15 check (intervalo_entre_min between 0 and 240),
  antecedencia_min_h int not null default 2 check (antecedencia_min_h between 0 and 168),
  janela_agenda_dias int not null default 30 check (janela_agenda_dias between 1 and 180),
  tolerancia_atraso_min int not null default 15 check (tolerancia_atraso_min between 0 and 120),
  antecedencia_remarcar_h int not null default 24 check (antecedencia_remarcar_h between 0 and 168),
  sinal_ativo boolean not null default false,
  sinal_valor numeric(10,2) check (sinal_valor is null or sinal_valor >= 0),
  pix_tipo text check (pix_tipo in ('cpf','cnpj','email','telefone','aleatoria')),
  pix_chave text,
  pix_nome text,
  -- produto
  plano text not null default 'completa' check (plano in ('bela','completa')),
  status text not null default 'configurando'
    check (status in ('configurando','teste','ativo','pausado','cancelado')),
  bela_pausada boolean not null default false,
  trial_ate date,
  onboarding_etapa int not null default 1,
  onboarding_inicio timestamptz,                   -- meta: configurar em até 15 min
  onboarding_fim timestamptz,
  config_versao int not null default 1,
  ultima_mensagem_em timestamptz,                  -- última mensagem de cliente recebida
  -- whatsapp
  evolution_instance text unique,
  evolution_status text not null default 'desconectado'
    check (evolution_status in ('desconectado','aguardando','conectado')),
  ics_token text unique default encode(extensions.gen_random_bytes(18),'hex'),
  created_at timestamptz not null default now()
);

create table public.servicos (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null references public.studios(id) on delete cascade,
  nome text not null,
  categoria text not null check (categoria in ('unhas','cilios','sobrancelha','outro')),
  descricao text,
  preco numeric(10,2) not null check (preco >= 0),
  duracao_min int not null check (duracao_min between 10 and 600),
  manutencao_dias int check (manutencao_dias is null or manutencao_dias between 1 and 365),
  servico_manutencao_id uuid references public.servicos(id) on delete set null,
  ativo boolean not null default true,
  ordem int not null default 0
);

create table public.servico_fotos (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null references public.studios(id) on delete cascade,
  servico_id uuid not null references public.servicos(id) on delete cascade,
  storage_path text not null,                      -- bucket bela-fotos
  ordem int not null default 0
);

-- Expediente: várias faixas por dia (o almoço é o intervalo entre duas faixas)
create table public.horarios_semana (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null references public.studios(id) on delete cascade,
  dia_semana int not null check (dia_semana between 0 and 6), -- 0 = domingo
  inicio time not null,
  fim time not null check (fim > inicio)
);

create table public.bloqueios (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null references public.studios(id) on delete cascade,
  inicio timestamptz not null,
  fim timestamptz not null check (fim > inicio),
  motivo text
);

create table public.clientes (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null references public.studios(id) on delete cascade,
  nome text,
  telefone text not null,                          -- E.164 sem "+"
  jid text,
  observacoes text,
  ultimo_atendimento date,
  ultimo_servico_id uuid references public.servicos(id) on delete set null,
  proxima_manutencao date,
  retorno_enviado_em timestamptz,
  created_at timestamptz not null default now(),
  unique (studio_id, telefone)
);

create table public.agendamentos (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null references public.studios(id) on delete cascade,
  cliente_id uuid not null references public.clientes(id),
  inicio timestamptz not null,
  fim timestamptz not null,
  ocupado_ate timestamptz not null,
  status text not null default 'agendado'
    check (status in ('pendente_sinal','agendado','confirmado','concluido','faltou','cancelado')),
  origem text not null check (origem in ('bela','manual','central')),
  valor_total numeric(10,2) not null default 0,
  sinal_status text not null default 'nao_exige'
    check (sinal_status in ('nao_exige','pendente','pago','expirado')),
  sinal_valor numeric(10,2),
  sinal_expira_em timestamptz,
  sinal_comprovante_path text,
  confirmacao_enviada_em timestamptz,
  confirmado_em timestamptz,
  reforco_enviado_em timestamptz,
  cancelado_motivo text,
  observacao text,
  created_at timestamptz not null default now(),
  check (fim > inicio and ocupado_ate >= fim),
  -- impede choque de horários na agenda
  constraint sem_choque exclude using gist (
    studio_id with =,
    tstzrange(inicio, ocupado_ate, '[)') with &&
  ) where (status not in ('cancelado','faltou'))
);

create table public.agendamento_itens (
  agendamento_id uuid not null references public.agendamentos(id) on delete cascade,
  servico_id uuid not null references public.servicos(id),
  preco numeric(10,2) not null,
  duracao_min int not null,
  primary key (agendamento_id, servico_id)
);

create table public.lista_espera (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null references public.studios(id) on delete cascade,
  cliente_id uuid not null references public.clientes(id),
  servico_id uuid not null references public.servicos(id),
  dia date not null,
  turno text not null default 'qualquer' check (turno in ('manha','tarde','noite','qualquer')),
  status text not null default 'aguardando'
    check (status in ('aguardando','oferecido','aceitou','expirou','cancelado')),
  oferta_inicio timestamptz,
  oferecido_em timestamptz,
  created_at timestamptz not null default now()
);

-- Log de toda mensagem que a Bela INICIA (não as respostas)
create table public.envios (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null references public.studios(id) on delete cascade,
  cliente_id uuid references public.clientes(id) on delete set null,
  agendamento_id uuid references public.agendamentos(id) on delete set null,
  tipo text not null check (tipo in ('confirmacao','reforco','retorno','lista_espera',
        'sinal_expirado','resumo_dia','aviso_profissional')),
  status text not null default 'enviado' check (status in ('enviado','erro')),
  erro text,
  created_at timestamptz not null default now()
);

-- Mensagens de cliente recebidas (para o card "fora do horário" e o admin).
-- Não guarda o conteúdo: só o fato.
create table public.mensagens_recebidas (
  id bigint generated always as identity primary key,
  studio_id uuid not null references public.studios(id) on delete cascade,
  telefone text not null,
  fora_expediente boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.admins (user_id uuid primary key references auth.users(id) on delete cascade);

-- Configuração do sistema (URL do n8n, segredo do webhook). Só funções definer leem.
create table public.config_sistema (
  chave text primary key,
  valor text not null
);

-- ---------------------------------------------------------------------
-- Índices
-- ---------------------------------------------------------------------
create index agendamentos_studio_inicio on public.agendamentos (studio_id, inicio);
create index agendamentos_cliente on public.agendamentos (cliente_id, inicio);
create index clientes_studio_manutencao on public.clientes (studio_id, proxima_manutencao);
create index lista_espera_studio_dia on public.lista_espera (studio_id, dia, status);
create index envios_studio_created on public.envios (studio_id, created_at);
create index mensagens_studio_created on public.mensagens_recebidas (studio_id, created_at);
create index servicos_studio on public.servicos (studio_id, ordem);
create index servico_fotos_servico on public.servico_fotos (servico_id, ordem);
create index horarios_studio on public.horarios_semana (studio_id, dia_semana);
create index bloqueios_studio on public.bloqueios (studio_id, inicio);
create unique index studios_telefone_whatsapp on public.studios (telefone_whatsapp)
  where telefone_whatsapp is not null;

-- ---------------------------------------------------------------------
-- Helpers de acesso
-- ---------------------------------------------------------------------
create or replace function public.bela_is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

create or replace function public.bela_meus_studios()
returns setof uuid language sql stable security definer set search_path = public as $$
  select id from public.studios where owner_id = auth.uid();
$$;

-- Chamada sem usuário logado = servidor (service role do n8n/edge, ou SQL direto).
create or replace function public.bela__eh_servidor()
returns boolean language sql stable as $$
  select auth.uid() is null and coalesce(auth.role(), '') <> 'anon';
$$;

-- Valida acesso ao studio. Escrita: servidor ou dona. Leitura: + admin.
create or replace function public.bela__autoriza(p_studio uuid, p_escrita boolean default true)
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if public.bela__eh_servidor() then return; end if;
  if exists (select 1 from public.studios where id = p_studio and owner_id = auth.uid()) then
    return;
  end if;
  if not p_escrita and public.bela_is_admin() then return; end if;
  raise exception 'sem_permissao' using errcode = '42501';
end $$;

-- ---------------------------------------------------------------------
-- Triggers em studios
-- ---------------------------------------------------------------------

-- A dona não altera campos de produto/whatsapp. Só admin, edge functions (service
-- role) e funções security definer (current_user = dono da função).
create or replace function public.bela__studios_protege()
returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated','anon') and not public.bela_is_admin() then
    if new.status is distinct from old.status
       or new.plano is distinct from old.plano
       or new.trial_ate is distinct from old.trial_ate
       or new.evolution_instance is distinct from old.evolution_instance
       or new.evolution_status is distinct from old.evolution_status
       or new.owner_id is distinct from old.owner_id
       or new.slug is distinct from old.slug
       or new.ics_token is distinct from old.ics_token
       or new.ultima_mensagem_em is distinct from old.ultima_mensagem_em
       or new.telefone_whatsapp is distinct from old.telefone_whatsapp then
      raise exception 'campo_protegido' using errcode = '42501',
        hint = 'status, plano, trial_ate, whatsapp e slug só mudam pelo admin ou pelo sistema';
    end if;
  end if;
  return new;
end $$;

create or replace function public.bela__studios_versao()
returns trigger language plpgsql as $$
begin
  new.config_versao := old.config_versao + 1;
  return new;
end $$;

-- disparam em ordem alfabética: a_ protege antes de b_ versionar
create trigger a_studios_protege before update on public.studios
  for each row execute function public.bela__studios_protege();
create trigger b_studios_versao before update on public.studios
  for each row execute function public.bela__studios_versao();

-- Alteração nas tabelas de configuração incrementa config_versao do studio
create or replace function public.bela__bump_versao()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_studio uuid;
begin
  if tg_op = 'DELETE' then v_studio := old.studio_id; else v_studio := new.studio_id; end if;
  update public.studios set config_versao = config_versao + 1 where id = v_studio;
  return null;
end $$;

create trigger servicos_versao after insert or update or delete on public.servicos
  for each row execute function public.bela__bump_versao();
create trigger servico_fotos_versao after insert or update or delete on public.servico_fotos
  for each row execute function public.bela__bump_versao();
create trigger horarios_versao after insert or update or delete on public.horarios_semana
  for each row execute function public.bela__bump_versao();
create trigger bloqueios_versao after insert or update or delete on public.bloqueios
  for each row execute function public.bela__bump_versao();

-- Serviço de manutenção precisa ser do mesmo studio
create or replace function public.bela__servico_valida()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.servico_manutencao_id is not null and not exists (
    select 1 from public.servicos where id = new.servico_manutencao_id and studio_id = new.studio_id
  ) then
    raise exception 'servico_manutencao_invalido';
  end if;
  return new;
end $$;

create trigger servicos_valida before insert or update on public.servicos
  for each row execute function public.bela__servico_valida();

-- Foto precisa ser de serviço do mesmo studio
create or replace function public.bela__foto_valida()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.servicos where id = new.servico_id and studio_id = new.studio_id) then
    raise exception 'servico_invalido';
  end if;
  return new;
end $$;

create trigger servico_fotos_valida before insert or update on public.servico_fotos
  for each row execute function public.bela__foto_valida();

-- Cliente/agendamento: cliente precisa ser do mesmo studio
create or replace function public.bela__cliente_mesmo_studio()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.clientes where id = new.cliente_id and studio_id = new.studio_id) then
    raise exception 'cliente_invalido';
  end if;
  return new;
end $$;

create trigger agendamentos_cliente_valida before insert or update of cliente_id, studio_id
  on public.agendamentos for each row execute function public.bela__cliente_mesmo_studio();
create trigger lista_espera_cliente_valida before insert or update of cliente_id, studio_id
  on public.lista_espera for each row execute function public.bela__cliente_mesmo_studio();

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
alter table public.studios enable row level security;
alter table public.servicos enable row level security;
alter table public.servico_fotos enable row level security;
alter table public.horarios_semana enable row level security;
alter table public.bloqueios enable row level security;
alter table public.clientes enable row level security;
alter table public.agendamentos enable row level security;
alter table public.agendamento_itens enable row level security;
alter table public.lista_espera enable row level security;
alter table public.envios enable row level security;
alter table public.mensagens_recebidas enable row level security;
alter table public.admins enable row level security;
alter table public.config_sistema enable row level security;  -- sem policies: ninguém via API

-- studios: dona lê/altera a sua; admin lê tudo. Criação só pela RPC bela_meu_studio.
create policy studios_dona_select on public.studios for select to authenticated
  using (owner_id = auth.uid() or public.bela_is_admin());
create policy studios_dona_update on public.studios for update to authenticated
  using (owner_id = auth.uid() or public.bela_is_admin())
  with check (owner_id = auth.uid() or public.bela_is_admin());

-- admins: cada um vê só a própria linha (para o front saber se é admin)
create policy admins_self on public.admins for select to authenticated
  using (user_id = auth.uid());

-- Tabelas filhas: dona faz tudo no próprio studio; admin só lê.
do $$
declare t text;
begin
  foreach t in array array['servicos','servico_fotos','horarios_semana','bloqueios',
                           'clientes','agendamentos','lista_espera'] loop
    execute format($f$
      create policy %1$s_dona on public.%1$I for all to authenticated
        using (studio_id in (select public.bela_meus_studios()))
        with check (studio_id in (select public.bela_meus_studios()));
      create policy %1$s_admin_select on public.%1$I for select to authenticated
        using (public.bela_is_admin());
    $f$, t);
  end loop;

  -- envios e mensagens: só leitura (quem escreve é o servidor)
  foreach t in array array['envios','mensagens_recebidas'] loop
    execute format($f$
      create policy %1$s_select on public.%1$I for select to authenticated
        using (studio_id in (select public.bela_meus_studios()) or public.bela_is_admin());
    $f$, t);
  end loop;
end $$;

-- itens: via agendamento
create policy agendamento_itens_dona on public.agendamento_itens for all to authenticated
  using (agendamento_id in (select id from public.agendamentos
                            where studio_id in (select public.bela_meus_studios())))
  with check (agendamento_id in (select id from public.agendamentos
                                 where studio_id in (select public.bela_meus_studios())));
create policy agendamento_itens_admin_select on public.agendamento_itens for select to authenticated
  using (public.bela_is_admin());

-- Sem acesso anônimo às tabelas da Bela. (Só nas tabelas da Bela: o projeto pode ser
-- compartilhado com outros sistemas, que não devem ser afetados.)
revoke all on public.studios, public.servicos, public.servico_fotos, public.horarios_semana,
  public.bloqueios, public.clientes, public.agendamentos, public.agendamento_itens,
  public.lista_espera, public.envios, public.mensagens_recebidas, public.admins,
  public.config_sistema
from anon;
revoke all on public.config_sistema from authenticated;

-- ---------------------------------------------------------------------
-- Storage
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('bela-fotos', 'bela-fotos', true, 2097152, array['image/webp','image/jpeg','image/png']),
  ('bela-comprovantes', 'bela-comprovantes', false, 10485760,
   array['image/webp','image/jpeg','image/png','application/pdf'])
on conflict (id) do nothing;

-- bela-fotos: leitura pública (bucket público); só a dona escreve em studio_id/...
create policy bela_fotos_dona_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'bela-fotos'
              and (storage.foldername(name))[1] in (select id::text from public.bela_meus_studios() id));
create policy bela_fotos_dona_update on storage.objects for update to authenticated
  using (bucket_id = 'bela-fotos'
         and (storage.foldername(name))[1] in (select id::text from public.bela_meus_studios() id));
create policy bela_fotos_dona_delete on storage.objects for delete to authenticated
  using (bucket_id = 'bela-fotos'
         and (storage.foldername(name))[1] in (select id::text from public.bela_meus_studios() id));
create policy bela_fotos_dona_select on storage.objects for select to authenticated
  using (bucket_id = 'bela-fotos'
         and (storage.foldername(name))[1] in (select id::text from public.bela_meus_studios() id));

-- bela-comprovantes: privado. Dona lê os do próprio studio; quem grava é o service role.
create policy bela_comprovantes_dona_select on storage.objects for select to authenticated
  using (bucket_id = 'bela-comprovantes'
         and (storage.foldername(name))[1] in (select id::text from public.bela_meus_studios() id));

-- >>>>> supabase/migrations/20261204000002_rpc.sql
-- =====================================================================
-- Bela — funções (RPC). Todas security definer.
-- Servidor (n8n/edge com service role): acesso a qualquer studio.
-- Painel (usuária logada): só o próprio studio; admin lê.
-- =====================================================================

-- pg_net (webhook bela-vaga-liberada). Opcional: se não existir, o aviso é ignorado.
do $$ begin
  create extension if not exists pg_net;
exception when others then
  raise notice 'pg_net indisponível: %', sqlerrm;
end $$;

-- ---------------------------------------------------------------------
-- Helpers internos (bela__*)
-- ---------------------------------------------------------------------

create or replace function public.bela__cfg(p_chave text)
returns text language sql stable security definer set search_path = public as $$
  select valor from public.config_sistema where chave = p_chave;
$$;

-- Só dígitos; número brasileiro sem DDI ganha 55.
create or replace function public.bela__tel(p text)
returns text language plpgsql immutable as $$
declare d text;
begin
  d := regexp_replace(coalesce(p, ''), '\D', '', 'g');
  if length(d) in (10, 11) then d := '55' || d; end if;
  if length(d) < 10 or length(d) > 15 then return null; end if;
  return d;
end $$;

create or replace function public.bela__recursos(p_plano text)
returns jsonb language sql immutable as $$
  select jsonb_build_object(
    'atendimento', true, 'fotos', true, 'agendar', true,
    'confirmacao', true, 'central', true, 'agenda', true, 'ics', true,
    'sinal', p_plano = 'completa',
    'lista_espera', p_plano = 'completa',
    'retorno', p_plano = 'completa',
    'numeros_mes', p_plano = 'completa'
  );
$$;

-- "sex 05/12 14:00" no fuso do studio
create or replace function public.bela__fmt(p_ts timestamptz, p_tz text)
returns text language sql stable as $$
  select (array['dom','seg','ter','qua','qui','sex','sáb'])
           [extract(dow from p_ts at time zone p_tz)::int + 1]
         || ' ' || to_char(p_ts at time zone p_tz, 'DD/MM HH24:MI');
$$;

create or replace function public.bela__turno_ok(p_hora time, p_turno text)
returns boolean language sql immutable as $$
  select case coalesce(p_turno, 'qualquer')
    when 'manha' then p_hora < time '12:00'
    when 'tarde' then p_hora >= time '12:00' and p_hora < time '18:00'
    when 'noite' then p_hora >= time '18:00'
    else true end;
$$;

-- Horários livres para uma duração total (minutos).
-- Passos de 30 min dentro de cada faixa; respeita bloqueios, agendamentos ativos
-- (até ocupado_ate), antecedência mínima e janela de agenda.
create or replace function public.bela__slots(
  p_studio uuid, p_dur int, p_de date, p_ate date,
  p_turno text default 'qualquer', p_limite int default 6, p_ignorar uuid default null
) returns setof timestamptz
language plpgsql stable security definer set search_path = public as $$
declare
  s public.studios;
  v_hoje date;
  v_min timestamptz;
  v_ate date;
begin
  select * into s from public.studios where id = p_studio;
  if not found or coalesce(p_dur, 0) <= 0 then return; end if;
  v_hoje := (now() at time zone s.timezone)::date;
  v_min := now() + make_interval(hours => s.antecedencia_min_h);
  v_ate := least(coalesce(p_ate, p_de), v_hoje + s.janela_agenda_dias);

  return query
  select distinct x.ini
  from generate_series(greatest(p_de, v_hoje)::timestamp, v_ate::timestamp, interval '1 day') as dd(dia)
  join public.horarios_semana h
    on h.studio_id = p_studio and h.dia_semana = extract(dow from dd.dia)::int
  cross join lateral generate_series(
    dd.dia::date + h.inicio,
    dd.dia::date + h.fim - make_interval(mins => p_dur),
    interval '30 minutes') as t(ts)
  cross join lateral (select t.ts at time zone s.timezone as ini) x
  where x.ini >= v_min
    and public.bela__turno_ok(t.ts::time, p_turno)
    and not exists (
      select 1 from public.agendamentos a
      where a.studio_id = p_studio
        and a.status not in ('cancelado','faltou')
        and (p_ignorar is null or a.id <> p_ignorar)
        and tstzrange(a.inicio, a.ocupado_ate, '[)')
            && tstzrange(x.ini, x.ini + make_interval(mins => p_dur + s.intervalo_entre_min), '[)'))
    and not exists (
      select 1 from public.bloqueios b
      where b.studio_id = p_studio
        and tstzrange(b.inicio, b.fim, '[)')
            && tstzrange(x.ini, x.ini + make_interval(mins => p_dur), '[)'))
  order by x.ini
  limit greatest(coalesce(p_limite, 6), 1);
end $$;

-- Soma de duração e preço dos serviços (ativos, do studio). n = qtd encontrada.
create or replace function public.bela__servicos_soma(p_studio uuid, p_servicos uuid[],
  out n int, out esperado int, out duracao int, out valor numeric)
language sql stable security definer set search_path = public as $$
  select count(*)::int,
         (select count(distinct x)::int from unnest(p_servicos) x),
         coalesce(sum(duracao_min), 0)::int,
         coalesce(sum(preco), 0)
  from public.servicos
  where studio_id = p_studio and ativo and id = any(p_servicos);
$$;

-- Agendamento em JSON (com serviços e cliente)
create or replace function public.bela__ag_json(p_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', a.id,
    'inicio', a.inicio,
    'fim', a.fim,
    'quando', public.bela__fmt(a.inicio, s.timezone),
    'status', a.status,
    'origem', a.origem,
    'valor_total', a.valor_total,
    'servicos', coalesce((select jsonb_agg(jsonb_build_object('id', sv.id, 'nome', sv.nome) order by sv.ordem, sv.nome)
                          from public.agendamento_itens i join public.servicos sv on sv.id = i.servico_id
                          where i.agendamento_id = a.id), '[]'::jsonb),
    'cliente', jsonb_build_object('id', c.id, 'nome', c.nome, 'telefone', c.telefone),
    'confirmacao_pendente', a.status = 'agendado' and a.confirmacao_enviada_em is not null,
    'confirmado', a.status = 'confirmado' or a.confirmado_em is not null,
    'sinal_pendente', a.sinal_status = 'pendente',
    'sinal_valor', a.sinal_valor,
    'sinal_expira_em', a.sinal_expira_em
  )
  from public.agendamentos a
  join public.studios s on s.id = a.studio_id
  join public.clientes c on c.id = a.cliente_id
  where a.id = p_id;
$$;

-- Próximos horários livres (para devolver junto com "horario_ocupado")
create or replace function public.bela__alternativas(p_studio uuid, p_dur int, p_perto timestamptz, p_ignorar uuid default null)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('inicio', x, 'quando', public.bela__fmt(x, s.timezone)) order by x), '[]'::jsonb)
  from public.studios s,
       lateral public.bela__slots(p_studio, p_dur,
         (p_perto at time zone s.timezone)::date,
         (p_perto at time zone s.timezone)::date + 7, 'qualquer', 3, p_ignorar) x
  where s.id = p_studio;
$$;

-- Avisa o n8n que um horário foi liberado (lista de espera, só plano completa)
create or replace function public.bela__vaga_liberada(p_studio uuid, p_inicio timestamptz)
returns void language plpgsql volatile security definer set search_path = public as $$
declare s public.studios; v_url text;
begin
  select * into s from public.studios where id = p_studio;
  if not found or s.plano <> 'completa' or p_inicio <= now() then return; end if;
  if not exists (select 1 from public.lista_espera
                 where studio_id = p_studio and status = 'aguardando'
                   and dia = (p_inicio at time zone s.timezone)::date) then
    return;
  end if;
  v_url := public.bela__cfg('n8n_url');
  if v_url is null then return; end if;
  begin
    execute 'select net.http_post(url := $1, body := $2, headers := $3)'
      using v_url || '/webhook/bela-vaga-liberada',
            jsonb_build_object('studio_id', p_studio, 'inicio', p_inicio),
            jsonb_build_object('Content-Type', 'application/json',
                               'x-bela-secret', coalesce(public.bela__cfg('webhook_secret'), ''));
  exception when others then
    raise warning 'bela__vaga_liberada falhou: %', sqlerrm;
  end;
end $$;

-- Upsert de cliente pelo telefone
create or replace function public.bela__cliente(p_studio uuid, p_tel text, p_nome text, p_jid text default null)
returns uuid language plpgsql volatile security definer set search_path = public as $$
declare v_id uuid;
begin
  insert into public.clientes (studio_id, telefone, nome, jid)
  values (p_studio, p_tel, nullif(trim(p_nome), ''), p_jid)
  on conflict (studio_id, telefone) do update
    set nome = coalesce(excluded.nome, public.clientes.nome),
        jid = coalesce(excluded.jid, public.clientes.jid)
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.bela__erro(p_erro text, p_extra jsonb default '{}'::jsonb)
returns jsonb language sql immutable as $$
  select jsonb_build_object('ok', false, 'erro', p_erro) || coalesce(p_extra, '{}'::jsonb);
$$;

-- ---------------------------------------------------------------------
-- Painel: studio da usuária
-- ---------------------------------------------------------------------

-- Devolve o studio da usuária logada; cria no primeiro login.
create or replace function public.bela_meu_studio()
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare s public.studios; v_nome text;
begin
  if auth.uid() is null then raise exception 'login_necessario' using errcode = '42501'; end if;
  select * into s from public.studios where owner_id = auth.uid();
  if not found then
    select coalesce(raw_user_meta_data->>'full_name', raw_user_meta_data->>'name', '')
      into v_nome from auth.users where id = auth.uid();
    insert into public.studios (owner_id, slug, nome_studio, nome_profissional, onboarding_inicio)
    values (auth.uid(), substr(replace(gen_random_uuid()::text, '-', ''), 1, 10), '', coalesce(v_nome, ''), now())
    returning * into s;
  end if;
  return to_jsonb(s) || jsonb_build_object(
    'recursos', public.bela__recursos(s.plano),
    'is_admin', public.bela_is_admin());
end $$;

-- "Ativar a Bela": configurando → teste, com período de teste.
create or replace function public.bela_ativar(p_studio uuid)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare s public.studios;
begin
  perform public.bela__autoriza(p_studio);
  select * into s from public.studios where id = p_studio for update;
  if s.status = 'configurando' then
    update public.studios
      set status = 'teste',
          trial_ate = (now() at time zone timezone)::date
                      + coalesce(public.bela__cfg('trial_dias')::int, 7),
          onboarding_fim = coalesce(onboarding_fim, now())
      where id = p_studio
      returning * into s;
  end if;
  return jsonb_build_object('ok', true, 'status', s.status, 'trial_ate', s.trial_ate);
end $$;

-- ---------------------------------------------------------------------
-- Configuração para o n8n
-- ---------------------------------------------------------------------
create or replace function public.bela__config_json(p_studio uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s public.studios; v_base text; v_rec jsonb;
begin
  select * into s from public.studios where id = p_studio;
  if not found then return null; end if;
  v_base := coalesce(public.bela__cfg('supabase_url'), '') || '/storage/v1/object/public/bela-fotos/';
  v_rec := public.bela__recursos(s.plano);
  return jsonb_build_object(
    'studio', jsonb_build_object(
      'id', s.id, 'slug', s.slug, 'nome_studio', s.nome_studio,
      'nome_profissional', s.nome_profissional, 'telefone_whatsapp', s.telefone_whatsapp,
      'endereco', s.endereco, 'referencia', s.referencia, 'timezone', s.timezone,
      'evolution_instance', s.evolution_instance),
    'fala', jsonb_build_object(
      'apresentacao', s.apresentacao, 'usa_emoji', s.usa_emoji,
      'chama_de_amor', s.chama_de_amor, 'jeito_de_falar', s.jeito_de_falar),
    'regras', jsonb_build_object(
      'intervalo_entre_min', s.intervalo_entre_min,
      'antecedencia_min_h', s.antecedencia_min_h,
      'janela_agenda_dias', s.janela_agenda_dias,
      'tolerancia_atraso_min', s.tolerancia_atraso_min,
      'antecedencia_remarcar_h', s.antecedencia_remarcar_h,
      'sinal', case when (v_rec->>'sinal')::boolean and s.sinal_ativo and coalesce(s.sinal_valor, 0) > 0
                    then jsonb_build_object('valor', s.sinal_valor, 'pix_tipo', s.pix_tipo,
                                            'pix_chave', s.pix_chave, 'pix_nome', s.pix_nome, 'prazo_h', 2)
               end),
    'servicos', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', sv.id, 'nome', sv.nome, 'categoria', sv.categoria, 'descricao', sv.descricao,
        'preco', sv.preco, 'duracao_min', sv.duracao_min,
        'manutencao_dias', sv.manutencao_dias, 'servico_manutencao_id', sv.servico_manutencao_id,
        'fotos', coalesce((select jsonb_agg(v_base || f.storage_path order by f.ordem)
                           from public.servico_fotos f where f.servico_id = sv.id), '[]'::jsonb)
      ) order by sv.ordem, sv.nome)
      from public.servicos sv where sv.studio_id = s.id and sv.ativo), '[]'::jsonb),
    'expediente', coalesce((
      select jsonb_agg(jsonb_build_object('dia_semana', h.dia_semana,
                                          'inicio', to_char(h.inicio, 'HH24:MI'),
                                          'fim', to_char(h.fim, 'HH24:MI'))
                       order by h.dia_semana, h.inicio)
      from public.horarios_semana h where h.studio_id = s.id), '[]'::jsonb),
    'plano', s.plano,
    'recursos', v_rec,
    'status', s.status,
    'bela_pausada', s.bela_pausada,
    'atende', s.status in ('teste','ativo') and not s.bela_pausada,
    'config_versao', s.config_versao,
    'agora', jsonb_build_object('iso', now(), 'local', public.bela__fmt(now(), s.timezone))
  );
end $$;

create or replace function public.bela_config(p_instance text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_id uuid;
begin
  select id into v_id from public.studios where evolution_instance = p_instance;
  if v_id is null then return null; end if;
  perform public.bela__autoriza(v_id, false);
  return public.bela__config_json(v_id);
end $$;

-- Mesma coisa, pelo id (usado pelo "testar a Bela" e pelo número central)
create or replace function public.bela_config_studio(p_studio uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.bela__autoriza(p_studio, false);
  return public.bela__config_json(p_studio);
end $$;

-- ---------------------------------------------------------------------
-- Agenda
-- ---------------------------------------------------------------------
create or replace function public.bela_horarios_livres(
  p_studio uuid, p_servicos uuid[], p_de date, p_ate date,
  p_turno text default 'qualquer', p_limite int default 6
) returns setof timestamptz
language plpgsql stable security definer set search_path = public as $$
declare v record;
begin
  perform public.bela__autoriza(p_studio, false);
  select * into v from public.bela__servicos_soma(p_studio, p_servicos);
  if v.n = 0 or v.n <> v.esperado then return; end if;
  return query select * from public.bela__slots(p_studio, v.duracao, p_de, p_ate, p_turno, p_limite);
end $$;

create or replace function public.bela_agendar(
  p_studio uuid, p_telefone text, p_nome text, p_servicos uuid[],
  p_inicio timestamptz, p_origem text default 'bela', p_observacao text default null
) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  s public.studios;
  v record;
  v_tel text;
  v_cli uuid;
  v_ag public.agendamentos;
  v_sinal boolean;
  v_dia date;
begin
  perform public.bela__autoriza(p_studio);
  if not public.bela__eh_servidor() then p_origem := 'manual'; end if;
  if p_origem not in ('bela','manual','central') then return public.bela__erro('origem_invalida'); end if;

  select * into s from public.studios where id = p_studio;
  v_tel := public.bela__tel(p_telefone);
  if v_tel is null then return public.bela__erro('telefone_invalido'); end if;

  select * into v from public.bela__servicos_soma(p_studio, p_servicos);
  if v.n = 0 or v.n <> v.esperado then return public.bela__erro('servico_invalido'); end if;
  if p_inicio is null then return public.bela__erro('horario_invalido'); end if;

  -- A Bela só marca em horário realmente livre (expediente, antecedência, bloqueios)
  if p_origem = 'bela' then
    v_dia := (p_inicio at time zone s.timezone)::date;
    if not exists (select 1 from public.bela__slots(p_studio, v.duracao, v_dia, v_dia, 'qualquer', 1000) x
                   where x = p_inicio) then
      return public.bela__erro('horario_ocupado',
        jsonb_build_object('alternativas', public.bela__alternativas(p_studio, v.duracao, p_inicio)));
    end if;
  end if;

  v_cli := public.bela__cliente(p_studio, v_tel, p_nome);
  v_sinal := s.plano = 'completa' and s.sinal_ativo and coalesce(s.sinal_valor, 0) > 0 and p_origem = 'bela';

  begin
    insert into public.agendamentos (
      studio_id, cliente_id, inicio, fim, ocupado_ate, status, origem, valor_total,
      sinal_status, sinal_valor, sinal_expira_em, observacao)
    values (
      p_studio, v_cli, p_inicio,
      p_inicio + make_interval(mins => v.duracao),
      p_inicio + make_interval(mins => v.duracao + s.intervalo_entre_min),
      case when v_sinal then 'pendente_sinal' else 'agendado' end,
      p_origem, v.valor,
      case when v_sinal then 'pendente' else 'nao_exige' end,
      case when v_sinal then s.sinal_valor end,
      case when v_sinal then now() + interval '2 hours' end,
      nullif(trim(p_observacao), ''))
    returning * into v_ag;
  exception when exclusion_violation then
    return public.bela__erro('horario_ocupado',
      jsonb_build_object('alternativas', public.bela__alternativas(p_studio, v.duracao, p_inicio)));
  end;

  insert into public.agendamento_itens (agendamento_id, servico_id, preco, duracao_min)
  select v_ag.id, sv.id, sv.preco, sv.duracao_min
  from public.servicos sv where sv.studio_id = p_studio and sv.id = any(p_servicos);

  return jsonb_build_object('ok', true, 'agendamento', public.bela__ag_json(v_ag.id))
    || case when v_sinal then jsonb_build_object('sinal', jsonb_build_object(
         'valor', s.sinal_valor, 'pix_tipo', s.pix_tipo, 'pix_chave', s.pix_chave,
         'pix_nome', s.pix_nome, 'expira_em', v_ag.sinal_expira_em,
         'expira_quando', public.bela__fmt(v_ag.sinal_expira_em, s.timezone)))
       else '{}'::jsonb end;
end $$;

create or replace function public.bela_remarcar(
  p_agendamento uuid, p_novo_inicio timestamptz, p_origem text default 'bela'
) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  a public.agendamentos;
  s public.studios;
  v_dur int;
  v_dia date;
  v_antigo timestamptz;
begin
  select * into a from public.agendamentos where id = p_agendamento for update;
  if not found then return public.bela__erro('nao_encontrado'); end if;
  perform public.bela__autoriza(a.studio_id);
  if not public.bela__eh_servidor() then p_origem := 'manual'; end if;
  select * into s from public.studios where id = a.studio_id;

  if a.status not in ('pendente_sinal','agendado','confirmado') then
    return public.bela__erro('status_invalido', jsonb_build_object('status', a.status));
  end if;
  if p_origem = 'bela' and a.inicio - now() < make_interval(hours => s.antecedencia_remarcar_h) then
    return public.bela__erro('fora_do_prazo', jsonb_build_object('prazo_h', s.antecedencia_remarcar_h));
  end if;

  select coalesce(sum(duracao_min), 0)::int into v_dur
  from public.agendamento_itens where agendamento_id = a.id;
  if v_dur = 0 then v_dur := (extract(epoch from a.fim - a.inicio) / 60)::int; end if;

  if p_origem = 'bela' then
    v_dia := (p_novo_inicio at time zone s.timezone)::date;
    if not exists (select 1 from public.bela__slots(a.studio_id, v_dur, v_dia, v_dia, 'qualquer', 1000, a.id) x
                   where x = p_novo_inicio) then
      return public.bela__erro('horario_ocupado',
        jsonb_build_object('alternativas', public.bela__alternativas(a.studio_id, v_dur, p_novo_inicio, a.id)));
    end if;
  end if;

  v_antigo := a.inicio;
  begin
    update public.agendamentos
      set inicio = p_novo_inicio,
          fim = p_novo_inicio + make_interval(mins => v_dur),
          ocupado_ate = p_novo_inicio + make_interval(mins => v_dur + s.intervalo_entre_min),
          status = case when status = 'confirmado' then 'agendado' else status end,
          confirmacao_enviada_em = null,
          confirmado_em = null,
          reforco_enviado_em = null
      where id = a.id;
  exception when exclusion_violation then
    return public.bela__erro('horario_ocupado',
      jsonb_build_object('alternativas', public.bela__alternativas(a.studio_id, v_dur, p_novo_inicio, a.id)));
  end;

  perform public.bela__vaga_liberada(a.studio_id, v_antigo);
  return jsonb_build_object('ok', true, 'agendamento', public.bela__ag_json(a.id),
                            'antes', public.bela__fmt(v_antigo, s.timezone));
end $$;

create or replace function public.bela_cancelar(p_agendamento uuid, p_motivo text default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare a public.agendamentos;
begin
  select * into a from public.agendamentos where id = p_agendamento for update;
  if not found then return public.bela__erro('nao_encontrado'); end if;
  perform public.bela__autoriza(a.studio_id);
  if a.status = 'cancelado' then return jsonb_build_object('ok', true, 'ja_cancelado', true); end if;
  if a.status not in ('pendente_sinal','agendado','confirmado') then
    return public.bela__erro('status_invalido', jsonb_build_object('status', a.status));
  end if;

  update public.agendamentos
    set status = 'cancelado',
        cancelado_motivo = nullif(trim(p_motivo), ''),
        sinal_status = case when sinal_status = 'pendente' then 'expirado' else sinal_status end
    where id = a.id;

  perform public.bela__vaga_liberada(a.studio_id, a.inicio);
  return jsonb_build_object('ok', true, 'agendamento', public.bela__ag_json(a.id));
end $$;

create or replace function public.bela_confirmar(p_agendamento uuid)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare a public.agendamentos;
begin
  select * into a from public.agendamentos where id = p_agendamento for update;
  if not found then return public.bela__erro('nao_encontrado'); end if;
  perform public.bela__autoriza(a.studio_id);
  if a.status = 'confirmado' then
    return jsonb_build_object('ok', true, 'agendamento', public.bela__ag_json(a.id));
  end if;
  if a.status = 'pendente_sinal' then return public.bela__erro('sinal_pendente'); end if;
  if a.status <> 'agendado' then
    return public.bela__erro('status_invalido', jsonb_build_object('status', a.status));
  end if;
  update public.agendamentos set status = 'confirmado', confirmado_em = now() where id = a.id;
  return jsonb_build_object('ok', true, 'agendamento', public.bela__ag_json(a.id));
end $$;

create or replace function public.bela_sinal_pago(
  p_agendamento uuid, p_comprovante_path text, p_valor_lido numeric
) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare a public.agendamentos;
begin
  select * into a from public.agendamentos where id = p_agendamento for update;
  if not found then return public.bela__erro('nao_encontrado'); end if;
  perform public.bela__autoriza(a.studio_id);

  if a.sinal_status = 'pago' then
    return jsonb_build_object('ok', true, 'ja_pago', true, 'agendamento', public.bela__ag_json(a.id));
  end if;
  if a.sinal_status = 'expirado' or a.status = 'cancelado' then return public.bela__erro('sinal_expirado'); end if;
  if a.sinal_status <> 'pendente' or a.status <> 'pendente_sinal' then
    return public.bela__erro('sem_sinal_pendente');
  end if;

  if p_comprovante_path is not null then
    update public.agendamentos set sinal_comprovante_path = p_comprovante_path where id = a.id;
  end if;

  if p_valor_lido is null or p_valor_lido < a.sinal_valor then
    return public.bela__erro('valor_divergente',
      jsonb_build_object('esperado', a.sinal_valor, 'lido', p_valor_lido));
  end if;

  update public.agendamentos
    set sinal_status = 'pago', status = 'agendado', sinal_expira_em = null
    where id = a.id;
  return jsonb_build_object('ok', true, 'agendamento', public.bela__ag_json(a.id));
end $$;

create or replace function public.bela_finalizar(p_agendamento uuid, p_resultado text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  a public.agendamentos;
  s public.studios;
  v_srv public.servicos;
  v_dia date;
begin
  if p_resultado not in ('concluido','faltou') then return public.bela__erro('resultado_invalido'); end if;
  select * into a from public.agendamentos where id = p_agendamento for update;
  if not found then return public.bela__erro('nao_encontrado'); end if;
  perform public.bela__autoriza(a.studio_id);
  if a.status not in ('agendado','confirmado','concluido','faltou') then
    return public.bela__erro('status_invalido', jsonb_build_object('status', a.status));
  end if;
  if a.status = p_resultado then return jsonb_build_object('ok', true); end if;
  if a.inicio > now() then return public.bela__erro('ainda_nao_aconteceu'); end if;

  -- voltar de "faltou" para ativo pode bater com outro horário
  begin
    update public.agendamentos set status = p_resultado where id = a.id;
  exception when exclusion_violation then
    return public.bela__erro('horario_ocupado');
  end;

  if p_resultado = 'concluido' then
    select * into s from public.studios where id = a.studio_id;
    v_dia := (a.inicio at time zone s.timezone)::date;
    -- serviço principal: o que tem manutenção; depois o mais caro
    select sv.* into v_srv
    from public.agendamento_itens i join public.servicos sv on sv.id = i.servico_id
    where i.agendamento_id = a.id
    order by (sv.manutencao_dias is not null) desc, i.preco desc, i.duracao_min desc
    limit 1;

    update public.clientes
      set ultimo_atendimento = v_dia,
          ultimo_servico_id = v_srv.id,
          proxima_manutencao = case when v_srv.manutencao_dias is not null
                                    then v_dia + v_srv.manutencao_dias end,
          retorno_enviado_em = null
      where id = a.cliente_id
        and (ultimo_atendimento is null or ultimo_atendimento <= v_dia);
  end if;

  return jsonb_build_object('ok', true, 'agendamento', public.bela__ag_json(a.id));
end $$;

-- 21h: o que passou e ficou sem marcação vira "concluido"
create or replace function public.bela_fechar_dia(p_studio uuid default null)
returns int language plpgsql volatile security definer set search_path = public as $$
declare r record; n int := 0;
begin
  if p_studio is null then
    if not public.bela__eh_servidor() then raise exception 'sem_permissao' using errcode = '42501'; end if;
  else
    perform public.bela__autoriza(p_studio);
  end if;
  for r in
    select id from public.agendamentos
    where status in ('agendado','confirmado') and fim < now()
      and (p_studio is null or studio_id = p_studio)
  loop
    perform public.bela_finalizar(r.id, 'concluido');
    n := n + 1;
  end loop;
  return n;
end $$;

-- ---------------------------------------------------------------------
-- Contexto da cliente (vai no prompt de cada mensagem)
-- ---------------------------------------------------------------------
create or replace function public.bela_cliente_contexto(p_studio uuid, p_telefone text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s public.studios; c public.clientes; v_tel text;
begin
  perform public.bela__autoriza(p_studio, false);
  select * into s from public.studios where id = p_studio;
  v_tel := public.bela__tel(p_telefone);
  select * into c from public.clientes where studio_id = p_studio and telefone = v_tel;
  if not found then
    return jsonb_build_object('cliente', null, 'nova', true, 'agendamentos_futuros', '[]'::jsonb,
                              'lista_espera', '[]'::jsonb, 'oferta_vaga_pendente', false);
  end if;
  return jsonb_build_object(
    'nova', false,
    'cliente', jsonb_build_object(
      'id', c.id, 'nome', c.nome, 'telefone', c.telefone, 'observacoes', c.observacoes,
      'ultimo_atendimento', c.ultimo_atendimento,
      'ultimo_servico', (select nome from public.servicos where id = c.ultimo_servico_id),
      'proxima_manutencao', c.proxima_manutencao),
    'agendamentos_futuros', coalesce((
      select jsonb_agg(public.bela__ag_json(a.id) order by a.inicio)
      from public.agendamentos a
      where a.cliente_id = c.id and a.fim > now()
        and a.status in ('pendente_sinal','agendado','confirmado')), '[]'::jsonb),
    'lista_espera', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', l.id, 'servico', sv.nome, 'dia', l.dia, 'turno', l.turno, 'status', l.status,
        'oferta', case when l.oferta_inicio is not null then public.bela__fmt(l.oferta_inicio, s.timezone) end)
        order by l.dia)
      from public.lista_espera l join public.servicos sv on sv.id = l.servico_id
      where l.cliente_id = c.id and l.status in ('aguardando','oferecido')), '[]'::jsonb),
    'oferta_vaga_pendente', exists (select 1 from public.lista_espera
                                    where cliente_id = c.id and status = 'oferecido')
  );
end $$;

-- ---------------------------------------------------------------------
-- Lista de espera (plano completa)
-- ---------------------------------------------------------------------
create or replace function public.bela_lista_espera_entrar(
  p_studio uuid, p_telefone text, p_nome text, p_servico uuid, p_dia date, p_turno text default 'qualquer'
) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare s public.studios; v_tel text; v_cli uuid; v_id uuid;
begin
  perform public.bela__autoriza(p_studio);
  select * into s from public.studios where id = p_studio;
  if not (public.bela__recursos(s.plano)->>'lista_espera')::boolean then
    return public.bela__erro('recurso_indisponivel');
  end if;
  if coalesce(p_turno, 'qualquer') not in ('manha','tarde','noite','qualquer') then
    return public.bela__erro('turno_invalido');
  end if;
  if p_dia < (now() at time zone s.timezone)::date then return public.bela__erro('dia_passado'); end if;
  if not exists (select 1 from public.servicos where id = p_servico and studio_id = p_studio and ativo) then
    return public.bela__erro('servico_invalido');
  end if;
  v_tel := public.bela__tel(p_telefone);
  if v_tel is null then return public.bela__erro('telefone_invalido'); end if;
  v_cli := public.bela__cliente(p_studio, v_tel, p_nome);

  select id into v_id from public.lista_espera
  where cliente_id = v_cli and servico_id = p_servico and dia = p_dia and status in ('aguardando','oferecido');
  if v_id is null then
    insert into public.lista_espera (studio_id, cliente_id, servico_id, dia, turno)
    values (p_studio, v_cli, p_servico, p_dia, coalesce(p_turno, 'qualquer'))
    returning id into v_id;
  end if;
  return jsonb_build_object('ok', true, 'lista_espera_id', v_id,
    'posicao', (select count(*) from public.lista_espera
                where studio_id = p_studio and dia = p_dia and status = 'aguardando'
                  and created_at <= (select created_at from public.lista_espera where id = v_id)));
end $$;

-- Procura a primeira da fila para a vaga que abriu e marca como "oferecido"
create or replace function public.bela_vaga_oferecer(p_studio uuid, p_inicio timestamptz)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare s public.studios; v_dia date; r record; v_slot timestamptz;
begin
  perform public.bela__autoriza(p_studio);
  select * into s from public.studios where id = p_studio;
  if not (public.bela__recursos(s.plano)->>'lista_espera')::boolean then
    return public.bela__erro('recurso_indisponivel');
  end if;
  v_dia := (p_inicio at time zone s.timezone)::date;

  for r in
    select l.id, l.turno, l.cliente_id, sv.id as servico_id, sv.nome as servico, sv.duracao_min,
           c.nome, c.telefone, c.jid
    from public.lista_espera l
    join public.servicos sv on sv.id = l.servico_id and sv.ativo
    join public.clientes c on c.id = l.cliente_id
    where l.studio_id = p_studio and l.dia = v_dia and l.status = 'aguardando'
      -- quem já tem horário nesse dia não recebe oferta
      and not exists (select 1 from public.agendamentos a
                      where a.cliente_id = l.cliente_id
                        and a.status in ('pendente_sinal','agendado','confirmado')
                        and (a.inicio at time zone s.timezone)::date = v_dia)
    order by l.created_at
    for update of l skip locked
  loop
    select x into v_slot
    from public.bela__slots(p_studio, r.duracao_min, v_dia, v_dia, r.turno, 100) x
    where x >= p_inicio - interval '1 minute'
    order by x limit 1;
    if v_slot is not null then
      update public.lista_espera
        set status = 'oferecido', oferta_inicio = v_slot, oferecido_em = now()
        where id = r.id;
      return jsonb_build_object('ok', true, 'lista_espera_id', r.id,
        'cliente', jsonb_build_object('id', r.cliente_id, 'nome', r.nome, 'telefone', r.telefone, 'jid', r.jid),
        'servico', jsonb_build_object('id', r.servico_id, 'nome', r.servico),
        'oferta_inicio', v_slot,
        'quando', public.bela__fmt(v_slot, s.timezone),
        'hoje', v_dia = (now() at time zone s.timezone)::date);
    end if;
  end loop;
  return public.bela__erro('sem_candidata');
end $$;

create or replace function public.bela_lista_espera_responder(p_studio uuid, p_telefone text, p_aceita boolean)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare l public.lista_espera; v_tel text; v_res jsonb;
begin
  perform public.bela__autoriza(p_studio);
  v_tel := public.bela__tel(p_telefone);
  select le.* into l
  from public.lista_espera le join public.clientes c on c.id = le.cliente_id
  where le.studio_id = p_studio and c.telefone = v_tel and le.status = 'oferecido'
  order by le.oferecido_em desc limit 1
  for update of le;
  if not found then return public.bela__erro('sem_oferta'); end if;

  if not p_aceita then
    update public.lista_espera set status = 'cancelado' where id = l.id;
    perform public.bela__vaga_liberada(p_studio, l.oferta_inicio);
    return jsonb_build_object('ok', true, 'aceitou', false);
  end if;

  v_res := public.bela_agendar(p_studio, v_tel, null, array[l.servico_id], l.oferta_inicio, 'bela');
  if (v_res->>'ok')::boolean then
    update public.lista_espera set status = 'aceitou' where id = l.id;
  else
    -- a vaga já foi ocupada: ela continua na fila
    update public.lista_espera set status = 'aguardando', oferta_inicio = null, oferecido_em = null
      where id = l.id;
    v_res := v_res || jsonb_build_object('erro', 'vaga_ocupada');
  end if;
  return v_res;
end $$;

-- Rotina (5 min): ofertas sem resposta há 15 min expiram. Devolve as vagas para oferecer à próxima.
create or replace function public.bela_lista_espera_expirar()
returns table (studio_id uuid, inicio timestamptz)
language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.bela__eh_servidor() then raise exception 'sem_permissao' using errcode = '42501'; end if;
  return query
  update public.lista_espera l
    set status = 'expirou'
    where l.status = 'oferecido' and l.oferecido_em < now() - interval '15 minutes'
    returning l.studio_id, l.oferta_inicio;
end $$;

-- ---------------------------------------------------------------------
-- Resumos e números
-- ---------------------------------------------------------------------
create or replace function public.bela_resumo_dia(p_studio uuid, p_dia date default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s public.studios; v_dia date; v_ini timestamptz; v_fim timestamptz;
begin
  perform public.bela__autoriza(p_studio, false);
  select * into s from public.studios where id = p_studio;
  v_dia := coalesce(p_dia, (now() at time zone s.timezone)::date);
  v_ini := v_dia::timestamp at time zone s.timezone;
  v_fim := (v_dia + 1)::timestamp at time zone s.timezone;
  return (
    select jsonb_build_object(
      'dia', v_dia,
      'agendamentos', coalesce(jsonb_agg(public.bela__ag_json(a.id) order by a.inicio)
                               filter (where a.id is not null), '[]'::jsonb),
      'total', count(a.id),
      'confirmados', count(a.id) filter (where a.status = 'confirmado' or a.confirmado_em is not null),
      'sinais_pendentes', count(a.id) filter (where a.sinal_status = 'pendente'),
      'faturamento_previsto', coalesce(sum(a.valor_total), 0)
    )
    from public.agendamentos a
    where a.studio_id = p_studio and a.inicio >= v_ini and a.inicio < v_fim
      and a.status not in ('cancelado','faltou')
  );
end $$;

create or replace function public.bela_numeros_mes(p_studio uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s public.studios; v_ini timestamptz; v_fim timestamptz; v_mes date;
begin
  perform public.bela__autoriza(p_studio, false);
  select * into s from public.studios where id = p_studio;
  if not (public.bela__recursos(s.plano)->>'numeros_mes')::boolean then
    return jsonb_build_object('disponivel', false);
  end if;
  v_mes := date_trunc('month', now() at time zone s.timezone)::date;
  v_ini := v_mes::timestamp at time zone s.timezone;
  v_fim := (v_mes + interval '1 month')::timestamp at time zone s.timezone;
  return jsonb_build_object(
    'disponivel', true,
    'mes', v_mes,
    'marcados_bela', (select count(*) from public.agendamentos
                      where studio_id = p_studio and origem = 'bela'
                        and created_at >= v_ini and created_at < v_fim
                        and status not in ('cancelado')),
    'valor_bela', (select coalesce(sum(valor_total), 0) from public.agendamentos
                   where studio_id = p_studio and origem = 'bela'
                     and created_at >= v_ini and created_at < v_fim
                     and status not in ('cancelado')),
    'confirmacoes', (select count(*) from public.agendamentos
                     where studio_id = p_studio and confirmado_em >= v_ini and confirmado_em < v_fim),
    'retornos_convertidos', (select count(distinct e.id) from public.envios e
                             join public.agendamentos a on a.cliente_id = e.cliente_id
                               and a.created_at > e.created_at
                               and a.created_at < e.created_at + interval '7 days'
                               and a.status <> 'cancelado'
                             where e.studio_id = p_studio and e.tipo = 'retorno' and e.status = 'enviado'
                               and e.created_at >= v_ini and e.created_at < v_fim),
    'fora_expediente', (select count(*) from public.mensagens_recebidas
                        where studio_id = p_studio and fora_expediente
                          and created_at >= v_ini and created_at < v_fim)
  );
end $$;

-- n8n registra cada mensagem de cliente recebida (sem conteúdo)
create or replace function public.bela_registrar_mensagem(p_studio uuid, p_telefone text)
returns void language plpgsql volatile security definer set search_path = public as $$
declare s public.studios; v_local timestamp;
begin
  if not public.bela__eh_servidor() then raise exception 'sem_permissao' using errcode = '42501'; end if;
  select * into s from public.studios where id = p_studio;
  if not found then return; end if;
  v_local := now() at time zone s.timezone;
  insert into public.mensagens_recebidas (studio_id, telefone, fora_expediente)
  values (p_studio, coalesce(public.bela__tel(p_telefone), p_telefone), not exists (
    select 1 from public.horarios_semana h
    where h.studio_id = p_studio and h.dia_semana = extract(dow from v_local)::int
      and v_local::time >= h.inicio and v_local::time < h.fim));
  update public.studios set ultima_mensagem_em = now() where id = p_studio;
end $$;

-- ---------------------------------------------------------------------
-- Permissões de execução
-- ---------------------------------------------------------------------
-- Só nas funções da Bela (bela*): o projeto pode ser compartilhado com outros sistemas.
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'bela%'
  loop
    execute format('revoke execute on function %s from public, anon', f.sig);
  end loop;
end $$;

-- RPCs do painel e do servidor
grant execute on function
  public.bela_is_admin(),
  public.bela_meus_studios(),
  public.bela_meu_studio(),
  public.bela_ativar(uuid),
  public.bela_config(text),
  public.bela_config_studio(uuid),
  public.bela_horarios_livres(uuid, uuid[], date, date, text, int),
  public.bela_agendar(uuid, text, text, uuid[], timestamptz, text, text),
  public.bela_remarcar(uuid, timestamptz, text),
  public.bela_cancelar(uuid, text),
  public.bela_confirmar(uuid),
  public.bela_sinal_pago(uuid, text, numeric),
  public.bela_finalizar(uuid, text),
  public.bela_fechar_dia(uuid),
  public.bela_cliente_contexto(uuid, text),
  public.bela_lista_espera_entrar(uuid, text, text, uuid, date, text),
  public.bela_lista_espera_responder(uuid, text, boolean),
  public.bela_vaga_oferecer(uuid, timestamptz),
  public.bela_lista_espera_expirar(),
  public.bela_resumo_dia(uuid, date),
  public.bela_numeros_mes(uuid),
  public.bela_registrar_mensagem(uuid, text)
to authenticated, service_role;

-- Helpers internos: só service role (e o dono das funções)
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'bela\_\_%'
  loop
    execute format('revoke execute on function %s from authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;

-- >>>>> supabase/migrations/20261204000003_endurecer.sql
-- Ajustes do verificador de segurança do Supabase.

-- 1) search_path fixo nas funções auxiliares que não são security definer
alter function public.bela__eh_servidor() set search_path = public;
alter function public.bela__erro(text, jsonb) set search_path = public;
alter function public.bela__fmt(timestamptz, text) set search_path = public;
alter function public.bela__recursos(text) set search_path = public;
alter function public.bela__studios_protege() set search_path = public;
alter function public.bela__studios_versao() set search_path = public;
alter function public.bela__tel(text) set search_path = public;
alter function public.bela__turno_ok(time, text) set search_path = public;

-- 2) Funções que só o servidor (n8n / edge functions, service role) chama:
--    fora do alcance de usuárias logadas no painel.
revoke execute on function
  public.bela_config(text),
  public.bela_config_studio(uuid),
  public.bela_cliente_contexto(uuid, text),
  public.bela_lista_espera_entrar(uuid, text, text, uuid, date, text),
  public.bela_lista_espera_responder(uuid, text, boolean),
  public.bela_vaga_oferecer(uuid, timestamptz),
  public.bela_lista_espera_expirar(),
  public.bela_registrar_mensagem(uuid, text),
  public.bela_fechar_dia(uuid)
from authenticated;

-- >>>>> supabase/migrations/20261204000004_permissoes.sql
-- Permissões explícitas nas tabelas da Bela.
-- Projetos Supabase novos não liberam tabelas para a API (anon/authenticated) automaticamente.
-- O RLS continua decidindo QUAIS linhas cada usuária vê; isto só libera o acesso à tabela.

-- studios: a dona lê e altera a sua (criação só pela RPC bela_meu_studio)
grant select, update on public.studios to authenticated;

-- tabelas do dia a dia: a dona faz tudo no próprio studio
grant select, insert, update, delete on
  public.servicos, public.servico_fotos, public.horarios_semana, public.bloqueios,
  public.clientes, public.agendamentos, public.agendamento_itens, public.lista_espera
to authenticated;

-- só leitura (quem escreve é o servidor)
grant select on public.envios, public.mensagens_recebidas, public.admins to authenticated;

-- servidor (n8n e edge functions, com service role): tudo
grant all on
  public.studios, public.servicos, public.servico_fotos, public.horarios_semana, public.bloqueios,
  public.clientes, public.agendamentos, public.agendamento_itens, public.lista_espera,
  public.envios, public.mensagens_recebidas, public.admins, public.config_sistema
to service_role;
grant usage, select on all sequences in schema public to service_role;

-- >>>>> supabase/migrations/20261204000005_agente.sql
-- Funções usadas pelas ferramentas do agente no n8n (service role).
-- O studio e o telefone vêm sempre da configuração e da mensagem recebida, nunca do modelo.
-- Toda ação sobre um agendamento confere se ele é daquela cliente, naquele studio.

-- Horários livres já formatados para o agente ("sáb 05/12 14:00"), com sugestões se o dia estiver cheio.
create or replace function public.bela_ver_horarios(
  p_studio uuid, p_servicos uuid[], p_de date, p_ate date default null,
  p_turno text default 'qualquer', p_limite int default 8
) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare s public.studios; v record; v_ate date; v_lista jsonb; v_prox jsonb;
begin
  perform public.bela__autoriza(p_studio, false);
  select * into s from public.studios where id = p_studio;
  select * into v from public.bela__servicos_soma(p_studio, p_servicos);
  if v.n = 0 or v.n <> v.esperado then
    return public.bela__erro('servico_invalido', jsonb_build_object('dica', 'use os ids da lista de serviços'));
  end if;
  v_ate := coalesce(p_ate, p_de);

  select coalesce(jsonb_agg(jsonb_build_object('inicio', x, 'quando', public.bela__fmt(x, s.timezone)) order by x), '[]'::jsonb)
    into v_lista
  from public.bela__slots(p_studio, v.duracao, p_de, v_ate, coalesce(p_turno, 'qualquer'),
                          least(greatest(coalesce(p_limite, 8), 1), 12)) x;

  if jsonb_array_length(v_lista) = 0 then
    select coalesce(jsonb_agg(jsonb_build_object('inicio', x, 'quando', public.bela__fmt(x, s.timezone)) order by x), '[]'::jsonb)
      into v_prox
    from public.bela__slots(p_studio, v.duracao, v_ate + 1, v_ate + 14, coalesce(p_turno, 'qualquer'), 3) x;
  end if;

  return jsonb_build_object('ok', true, 'duracao_min', v.duracao, 'valor_total', v.valor, 'horarios', v_lista)
    || case when v_prox is not null then jsonb_build_object('proximos_livres', v_prox) else '{}'::jsonb end;
end $$;

-- O agendamento é desta cliente, neste studio?
create or replace function public.bela__ag_da_cliente(p_studio uuid, p_telefone text, p_agendamento uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.agendamentos a join public.clientes c on c.id = a.cliente_id
    where a.id = p_agendamento and a.studio_id = p_studio and c.telefone = public.bela__tel(p_telefone));
$$;

create or replace function public.bela_agente_remarcar(
  p_studio uuid, p_telefone text, p_agendamento uuid, p_novo_inicio timestamptz
) returns jsonb language plpgsql volatile security definer set search_path = public as $$
begin
  perform public.bela__autoriza(p_studio);
  if not public.bela__ag_da_cliente(p_studio, p_telefone, p_agendamento) then
    return public.bela__erro('agendamento_nao_encontrado');
  end if;
  return public.bela_remarcar(p_agendamento, p_novo_inicio, 'bela');
end $$;

create or replace function public.bela_agente_cancelar(
  p_studio uuid, p_telefone text, p_agendamento uuid, p_motivo text default null
) returns jsonb language plpgsql volatile security definer set search_path = public as $$
begin
  perform public.bela__autoriza(p_studio);
  if not public.bela__ag_da_cliente(p_studio, p_telefone, p_agendamento) then
    return public.bela__erro('agendamento_nao_encontrado');
  end if;
  return public.bela_cancelar(p_agendamento, coalesce(nullif(trim(p_motivo), ''), 'cliente pediu pelo WhatsApp'));
end $$;

create or replace function public.bela_agente_confirmar(
  p_studio uuid, p_telefone text, p_agendamento uuid
) returns jsonb language plpgsql volatile security definer set search_path = public as $$
begin
  perform public.bela__autoriza(p_studio);
  if not public.bela__ag_da_cliente(p_studio, p_telefone, p_agendamento) then
    return public.bela__erro('agendamento_nao_encontrado');
  end if;
  return public.bela_confirmar(p_agendamento);
end $$;

-- Comprovante de Pix: aplica no sinal pendente mais recente da cliente
create or replace function public.bela_agente_sinal_pago(
  p_studio uuid, p_telefone text, p_valor numeric, p_comprovante_path text default null
) returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_id uuid;
begin
  perform public.bela__autoriza(p_studio);
  select a.id into v_id
  from public.agendamentos a join public.clientes c on c.id = a.cliente_id
  where a.studio_id = p_studio and c.telefone = public.bela__tel(p_telefone)
    and a.status = 'pendente_sinal' and a.sinal_status = 'pendente'
  order by a.created_at desc limit 1;
  if v_id is null then return public.bela__erro('sem_sinal_pendente'); end if;
  return public.bela_sinal_pago(v_id, p_comprovante_path, p_valor);
end $$;

-- Só o servidor (n8n com service role)
revoke execute on function
  public.bela_ver_horarios(uuid, uuid[], date, date, text, int),
  public.bela__ag_da_cliente(uuid, text, uuid),
  public.bela_agente_remarcar(uuid, text, uuid, timestamptz),
  public.bela_agente_cancelar(uuid, text, uuid, text),
  public.bela_agente_confirmar(uuid, text, uuid),
  public.bela_agente_sinal_pago(uuid, text, numeric, text)
from public, anon, authenticated;
grant execute on function
  public.bela_ver_horarios(uuid, uuid[], date, date, text, int),
  public.bela__ag_da_cliente(uuid, text, uuid),
  public.bela_agente_remarcar(uuid, text, uuid, timestamptz),
  public.bela_agente_cancelar(uuid, text, uuid, text),
  public.bela_agente_confirmar(uuid, text, uuid),
  public.bela_agente_sinal_pago(uuid, text, numeric, text)
to service_role;

-- >>>>> supabase/migrations/20261205000001_rotinas_central.sql
-- =====================================================================
-- Bela — rotinas (confirmação, reforço, sinal expirado, resumo, retorno,
-- lista de espera, fechar o dia), a profissional falando com a Bela pelo
-- próprio WhatsApp (conversa "Você") e "testar a Bela".
-- Tudo aqui é chamado só pelo servidor (n8n com a chave secret).
-- =====================================================================

-- Texto do que a Bela mandou por conta própria: entra no contexto da cliente,
-- para o agente saber o que foi oferecido quando ela responder.
alter table public.envios add column if not exists texto text;
create index if not exists envios_cliente_idx on public.envios (cliente_id, created_at desc);

-- ---------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------

-- Variações de um celular brasileiro com e sem o 9 (contas antigas do WhatsApp
-- ainda chegam com 8 dígitos depois do DDD).
create or replace function public.bela__tel_variantes(p text)
returns text[] language plpgsql immutable set search_path = public as $$
declare d text;
begin
  d := public.bela__tel(p);
  if d is null then return array[]::text[]; end if;
  if length(d) = 13 and substr(d, 5, 1) = '9' then
    return array[d, substr(d, 1, 4) || substr(d, 6)];
  elsif length(d) = 12 and substr(d, 5, 1) in ('6','7','8','9') then
    return array[d, substr(d, 1, 4) || '9' || substr(d, 5)];
  end if;
  return array[d];
end $$;

-- Primeiro nome, para as mensagens
create or replace function public.bela__primeiro_nome(p text)
returns text language sql immutable set search_path = public as $$
  select nullif(split_part(trim(coalesce(p, '')), ' ', 1), '');
$$;

-- Estilo do studio que o n8n usa para escrever as mensagens proativas
create or replace function public.bela__estilo(s public.studios)
returns jsonb language sql stable set search_path = public as $$
  select jsonb_build_object('usa_emoji', s.usa_emoji, 'chama_de_amor', s.chama_de_amor,
                            'apresentacao', s.apresentacao, 'nome_profissional', s.nome_profissional,
                            'nome_studio', s.nome_studio, 'timezone', s.timezone);
$$;

-- Item de envio para uma cliente
create or replace function public.bela__item_cliente(
  s public.studios, p_tipo text, p_cliente uuid, p_agendamento uuid, p_dados jsonb
) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'canal', 'cliente', 'tipo', p_tipo, 'studio_id', s.id, 'instance', s.evolution_instance,
    'numero', c.telefone, 'cliente_id', c.id, 'agendamento_id', p_agendamento,
    'nome', public.bela__primeiro_nome(c.nome), 'estilo', public.bela__estilo(s),
    'dados', coalesce(p_dados, '{}'::jsonb) ||
             case when p_agendamento is not null then jsonb_build_object('agendamento', public.bela__ag_json(p_agendamento))
                  else '{}'::jsonb end)
  from public.clientes c where c.id = p_cliente;
$$;

-- Item de aviso para a profissional: sai pela instância do próprio studio para o número
-- dela (cai na conversa dela com ela mesma, "Você"). Não existe número central.
create or replace function public.bela__item_pro(s public.studios, p_tipo text, p_dados jsonb)
returns jsonb language sql stable set search_path = public as $$
  select case when s.telefone_whatsapp is null or s.evolution_instance is null then null else jsonb_build_object(
    'canal', 'profissional', 'tipo', p_tipo, 'studio_id', s.id, 'instance', s.evolution_instance,
    'numero', s.telefone_whatsapp,
    'nome', public.bela__primeiro_nome(s.nome_profissional), 'estilo', public.bela__estilo(s),
    'dados', coalesce(p_dados, '{}'::jsonb)) end;
$$;

-- Oferece a vaga que abriu para a primeira da lista de espera e devolve o item de envio
create or replace function public.bela__oferta_item(p_studio uuid, p_inicio timestamptz)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare s public.studios; v jsonb;
begin
  select * into s from public.studios where id = p_studio;
  if not found or s.status not in ('teste','ativo') or s.bela_pausada or s.evolution_instance is null then
    return null;
  end if;
  v := public.bela_vaga_oferecer(p_studio, p_inicio);
  if not coalesce((v->>'ok')::boolean, false) then return null; end if;
  return public.bela__item_cliente(s, 'lista_espera', (v->'cliente'->>'id')::uuid, null,
    jsonb_build_object('inicio', v->'oferta_inicio', 'quando', v->>'quando', 'hoje', v->'hoje',
                       'hora', to_char((v->>'oferta_inicio')::timestamptz at time zone s.timezone, 'HH24:MI'),
                       'servico', v->'servico'->>'nome'));
end $$;

-- ---------------------------------------------------------------------
-- Rotina principal (o n8n chama a cada 10 min)
-- Marca o que vai sair ANTES de devolver, para duas execuções nunca mandarem a mesma mensagem.
-- ---------------------------------------------------------------------
create or replace function public.bela_rotina_coletar()
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  s public.studios;
  r record;
  v_cli jsonb := '[]'::jsonb;
  v_pro jsonb := '[]'::jsonb;
  v_item jsonb;
  v_local timestamp; v_hoje date; v_hora time; v_ini_dia timestamptz;
  v_cota int;
  v_srv public.servicos;
  v_de date;
  v_slots jsonb;
  v_arr timestamptz[];
  v_x timestamptz;
  v_b timestamptz;
  v_resumo jsonb;
begin
  if not public.bela__eh_servidor() then raise exception 'sem_permissao' using errcode = '42501'; end if;

  -- Lista de espera: ofertas sem resposta há 15 min passam para a próxima da fila
  for r in select * from public.bela_lista_espera_expirar() loop
    v_item := public.bela__oferta_item(r.studio_id, r.inicio);
    if v_item is not null then v_cli := v_cli || jsonb_build_array(v_item); end if;
  end loop;

  for s in
    select * from public.studios
    where status in ('teste','ativo') and not bela_pausada and evolution_instance is not null
  loop
    v_local := now() at time zone s.timezone;
    v_hoje := v_local::date;
    v_hora := v_local::time;
    v_ini_dia := v_hoje::timestamp at time zone s.timezone;

    -- Fechar o dia (21h): o que passou e ficou sem marcação vira "concluido" e calcula a manutenção
    if v_hora >= time '21:00' then perform public.bela_fechar_dia(s.id); end if;

    -- Sinal não pago no prazo: libera o horário
    for r in
      update public.agendamentos a
        set status = 'cancelado', sinal_status = 'expirado', cancelado_motivo = 'sinal_expirado'
        where a.studio_id = s.id and a.status = 'pendente_sinal' and a.sinal_status = 'pendente'
          and a.sinal_expira_em < now()
        returning a.id, a.cliente_id, a.inicio
    loop
      v_cli := v_cli || jsonb_build_array(public.bela__item_cliente(s, 'sinal_expirado', r.cliente_id, r.id, null));
      v_item := public.bela__item_pro(s, 'aviso_profissional',
                  jsonb_build_object('motivo', 'sinal_expirado', 'agendamento', public.bela__ag_json(r.id)));
      if v_item is not null then v_pro := v_pro || jsonb_build_array(v_item); end if;
      perform public.bela__vaga_liberada(s.id, r.inicio);
    end loop;

    -- Resumo do dia para a profissional (7h às 9h, uma vez por dia, só se houver horário)
    if v_hora >= time '07:00' and v_hora < time '09:00' and s.telefone_whatsapp is not null
       and not exists (select 1 from public.envios
                       where studio_id = s.id and tipo = 'resumo_dia' and created_at >= v_ini_dia) then
      v_resumo := public.bela_resumo_dia(s.id, v_hoje);
      if coalesce((v_resumo->>'total')::int, 0) > 0 then
        insert into public.envios (studio_id, tipo, status) values (s.id, 'resumo_dia', 'enviado');
        v_pro := v_pro || jsonb_build_array(public.bela__item_pro(s, 'resumo_dia', v_resumo));
      end if;
    end if;

    -- Daqui para baixo são mensagens que a Bela INICIA para clientes: só das 8h às 20h, até 30 por dia
    continue when v_hora < time '08:00' or v_hora >= time '20:00';
    -- até 30 por dia e 10 por rodada (a rodada seguinte, 10 min depois, continua)
    v_cota := least(10, 30 - (select count(*) from public.envios
                    where studio_id = s.id and status = 'enviado' and created_at >= v_ini_dia
                      and tipo in ('confirmacao','reforco','retorno','lista_espera')));
    continue when v_cota <= 0;

    -- Confirmação de véspera (a partir das 18h). Quem marcou nas últimas 12 h não precisa.
    if v_hora >= time '18:00' then
      for r in
        select a.id, a.cliente_id from public.agendamentos a
        where a.studio_id = s.id and a.status = 'agendado' and a.confirmacao_enviada_em is null
          and a.confirmado_em is null
          and (a.inicio at time zone s.timezone)::date = v_hoje + 1
          and a.created_at < now() - interval '12 hours'
        order by a.inicio
        limit v_cota
        for update of a skip locked
      loop
        update public.agendamentos set confirmacao_enviada_em = now() where id = r.id;
        v_cli := v_cli || jsonb_build_array(public.bela__item_cliente(s, 'confirmacao', r.cliente_id, r.id, null));
        v_cota := v_cota - 1;
      end loop;
    end if;

    -- Reforço (9h às 11h): horário de hoje depois do meio-dia, sem resposta à confirmação
    if v_cota > 0 and v_hora >= time '09:00' and v_hora < time '11:00' then
      for r in
        select a.id, a.cliente_id from public.agendamentos a
        where a.studio_id = s.id and a.status = 'agendado' and a.confirmado_em is null
          and a.confirmacao_enviada_em is not null and a.reforco_enviado_em is null
          and (a.inicio at time zone s.timezone)::date = v_hoje
          and (a.inicio at time zone s.timezone)::time >= time '12:00'
        order by a.inicio
        limit v_cota
        for update of a skip locked
      loop
        update public.agendamentos set reforco_enviado_em = now() where id = r.id;
        v_cli := v_cli || jsonb_build_array(public.bela__item_cliente(s, 'reforco', r.cliente_id, r.id, null));
        v_cota := v_cota - 1;
      end loop;
    end if;

    -- Retorno de manutenção (10h às 19h, plano completa): uma vez por ciclo, com 2 horários livres
    if v_cota > 0 and v_hora >= time '10:00' and v_hora < time '19:00'
       and (public.bela__recursos(s.plano)->>'retorno')::boolean then
      for r in
        select c.* from public.clientes c
        where c.studio_id = s.id and c.retorno_enviado_em is null and c.ultimo_servico_id is not null
          and c.proxima_manutencao between v_hoje - 7 and v_hoje + 3
          and not exists (select 1 from public.agendamentos a
                          where a.cliente_id = c.id and a.fim > now()
                            and a.status in ('pendente_sinal','agendado','confirmado'))
          and not exists (select 1 from public.lista_espera l
                          where l.cliente_id = c.id and l.status in ('aguardando','oferecido'))
          and not exists (select 1 from public.envios e
                          where e.cliente_id = c.id and e.created_at > now() - interval '24 hours')
        order by c.proxima_manutencao
        limit v_cota
        for update of c skip locked
      loop
        select sv.* into v_srv from public.servicos sv
        where sv.id = coalesce((select servico_manutencao_id from public.servicos where id = r.ultimo_servico_id),
                               r.ultimo_servico_id)
          and sv.ativo;
        continue when v_srv.id is null;
        v_de := greatest(v_hoje + 1, r.proxima_manutencao - 1);
        -- dois horários com pelo menos 3 h de diferença (um de manhã e outro à tarde, ou outro dia)
        select array_agg(x order by x) into v_arr
        from public.bela__slots(s.id, v_srv.duracao_min, v_de, v_de + 6, 'qualquer', 40) x;
        continue when v_arr is null;
        v_b := null;
        foreach v_x in array v_arr loop
          if v_x >= v_arr[1] + interval '3 hours' then v_b := v_x; exit; end if;
        end loop;
        if v_b is null and array_length(v_arr, 1) > 1 then v_b := v_arr[2]; end if;
        select jsonb_agg(jsonb_build_object('inicio', x, 'quando', public.bela__fmt(x, s.timezone)) order by x)
          into v_slots
        from unnest(array_remove(array[v_arr[1], v_b], null)) x;
        update public.clientes set retorno_enviado_em = now() where id = r.id;
        v_cli := v_cli || jsonb_build_array(public.bela__item_cliente(s, 'retorno', r.id, null,
                   jsonb_build_object('servico', v_srv.nome, 'servico_id', v_srv.id, 'horarios', v_slots,
                                      'ultimo_servico', (select nome from public.servicos where id = r.ultimo_servico_id))));
        v_cota := v_cota - 1;
      end loop;
    end if;
  end loop;

  return jsonb_build_object('clientes', v_cli, 'profissionais', v_pro);
end $$;

-- Vaga liberada agora (webhook bela-vaga-liberada): mesmo formato da rotina
create or replace function public.bela_rotina_vaga(p_studio uuid, p_inicio timestamptz)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v jsonb;
begin
  if not public.bela__eh_servidor() then raise exception 'sem_permissao' using errcode = '42501'; end if;
  v := public.bela__oferta_item(p_studio, p_inicio);
  return jsonb_build_object('clientes', case when v is null then '[]'::jsonb else jsonb_build_array(v) end,
                            'profissionais', '[]'::jsonb);
end $$;

-- Registra cada envio da rotina. Se falhou, devolve a marcação para tentar de novo (no máximo 2 erros por dia).
create or replace function public.bela_envio_registrar(p_item jsonb, p_ok boolean, p_erro text default null, p_texto text default null)
returns void language plpgsql volatile security definer set search_path = public as $$
declare
  v_tipo text := p_item->>'tipo';
  v_studio uuid := (p_item->>'studio_id')::uuid;
  v_cli uuid := nullif(p_item->>'cliente_id', '')::uuid;
  v_ag uuid := nullif(p_item->>'agendamento_id', '')::uuid;
  v_erros int;
begin
  if not public.bela__eh_servidor() then raise exception 'sem_permissao' using errcode = '42501'; end if;
  if v_tipo = 'resumo_dia' and p_ok then return; end if;  -- já registrado ao separar
  insert into public.envios (studio_id, cliente_id, agendamento_id, tipo, status, erro, texto)
  values (v_studio, v_cli, v_ag, v_tipo, case when p_ok then 'enviado' else 'erro' end,
          case when p_ok then null else left(coalesce(p_erro, 'falha no envio'), 300) end,
          case when p_item->>'canal' = 'cliente' then p_texto end);
  if p_ok then return; end if;

  select count(*) into v_erros from public.envios
  where studio_id = v_studio and tipo = v_tipo and status = 'erro' and created_at > now() - interval '1 day'
    and cliente_id is not distinct from v_cli and agendamento_id is not distinct from v_ag;
  if v_erros >= 2 then return; end if;

  if v_tipo = 'confirmacao' then
    update public.agendamentos set confirmacao_enviada_em = null where id = v_ag;
  elsif v_tipo = 'reforco' then
    update public.agendamentos set reforco_enviado_em = null where id = v_ag;
  elsif v_tipo = 'retorno' then
    update public.clientes set retorno_enviado_em = null where id = v_cli;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Contexto da cliente: agora inclui o que a Bela mandou por conta própria nos últimos 3 dias
-- ---------------------------------------------------------------------
create or replace function public.bela_cliente_contexto(p_studio uuid, p_telefone text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s public.studios; c public.clientes; v_tel text;
begin
  perform public.bela__autoriza(p_studio, false);
  select * into s from public.studios where id = p_studio;
  v_tel := public.bela__tel(p_telefone);
  select * into c from public.clientes where studio_id = p_studio and telefone = v_tel;
  if not found then
    return jsonb_build_object('cliente', null, 'nova', true, 'agendamentos_futuros', '[]'::jsonb,
                              'lista_espera', '[]'::jsonb, 'oferta_vaga_pendente', false,
                              'mensagens_bela', '[]'::jsonb);
  end if;
  return jsonb_build_object(
    'nova', false,
    'cliente', jsonb_build_object(
      'id', c.id, 'nome', c.nome, 'telefone', c.telefone, 'observacoes', c.observacoes,
      'ultimo_atendimento', c.ultimo_atendimento,
      'ultimo_servico', (select nome from public.servicos where id = c.ultimo_servico_id),
      'proxima_manutencao', c.proxima_manutencao),
    'agendamentos_futuros', coalesce((
      select jsonb_agg(public.bela__ag_json(a.id) order by a.inicio)
      from public.agendamentos a
      where a.cliente_id = c.id and a.fim > now()
        and a.status in ('pendente_sinal','agendado','confirmado')), '[]'::jsonb),
    'lista_espera', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', l.id, 'servico', sv.nome, 'dia', l.dia, 'turno', l.turno, 'status', l.status,
        'oferta', case when l.oferta_inicio is not null then public.bela__fmt(l.oferta_inicio, s.timezone) end)
        order by l.dia)
      from public.lista_espera l join public.servicos sv on sv.id = l.servico_id
      where l.cliente_id = c.id and l.status in ('aguardando','oferecido')), '[]'::jsonb),
    'oferta_vaga_pendente', exists (select 1 from public.lista_espera
                                    where cliente_id = c.id and status = 'oferecido'),
    'mensagens_bela', coalesce((
      select jsonb_agg(jsonb_build_object('tipo', e.tipo, 'quando', public.bela__fmt(e.created_at, s.timezone),
                                          'texto', e.texto) order by e.created_at)
      from (select * from public.envios
            where cliente_id = c.id and status = 'enviado' and texto is not null
              and created_at > now() - interval '3 days'
            order by created_at desc limit 4) e), '[]'::jsonb)
  );
end $$;

-- ---------------------------------------------------------------------
-- A profissional conversa com a Bela (pela conversa "Você" do WhatsApp dela;
-- o n8n acha o studio pela instância, com bela_config)
-- ---------------------------------------------------------------------

-- Agenda de um período (para "o que eu tenho amanhã / essa semana?")
create or replace function public.bela_central_agenda(p_studio uuid, p_de date, p_ate date default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s public.studios;
begin
  if not public.bela__eh_servidor() then raise exception 'sem_permissao' using errcode = '42501'; end if;
  select * into s from public.studios where id = p_studio;
  return jsonb_build_object('ok', true, 'agendamentos', coalesce((
    select jsonb_agg(public.bela__ag_json(a.id) order by a.inicio)
    from public.agendamentos a
    where a.studio_id = p_studio
      and a.inicio >= p_de::timestamp at time zone s.timezone
      and a.inicio < (coalesce(p_ate, p_de) + 1)::timestamp at time zone s.timezone
      and a.status not in ('cancelado')), '[]'::jsonb),
    'bloqueios', coalesce((
    select jsonb_agg(jsonb_build_object('id', b.id, 'de', public.bela__fmt(b.inicio, s.timezone),
                                        'ate', to_char(b.fim at time zone s.timezone, 'HH24:MI'), 'motivo', b.motivo)
                     order by b.inicio)
    from public.bloqueios b
    where b.studio_id = p_studio
      and b.fim > p_de::timestamp at time zone s.timezone
      and b.inicio < (coalesce(p_ate, p_de) + 1)::timestamp at time zone s.timezone), '[]'::jsonb));
end $$;

-- Ações da profissional sobre um horário: sempre conferindo que é do studio dela
create or replace function public.bela__ag_do_studio(p_studio uuid, p_agendamento uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.agendamentos where id = p_agendamento and studio_id = p_studio);
$$;

create or replace function public.bela_central_cancelar(p_studio uuid, p_agendamento uuid, p_motivo text default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.bela__eh_servidor() then raise exception 'sem_permissao' using errcode = '42501'; end if;
  if not public.bela__ag_do_studio(p_studio, p_agendamento) then return public.bela__erro('nao_encontrado'); end if;
  return public.bela_cancelar(p_agendamento, coalesce(nullif(trim(p_motivo), ''), 'cancelado pela profissional'));
end $$;

create or replace function public.bela_central_remarcar(p_studio uuid, p_agendamento uuid, p_novo_inicio timestamptz)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.bela__eh_servidor() then raise exception 'sem_permissao' using errcode = '42501'; end if;
  if not public.bela__ag_do_studio(p_studio, p_agendamento) then return public.bela__erro('nao_encontrado'); end if;
  return public.bela_remarcar(p_agendamento, p_novo_inicio, 'central');
end $$;

create or replace function public.bela_central_finalizar(p_studio uuid, p_agendamento uuid, p_resultado text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.bela__eh_servidor() then raise exception 'sem_permissao' using errcode = '42501'; end if;
  if not public.bela__ag_do_studio(p_studio, p_agendamento) then return public.bela__erro('nao_encontrado'); end if;
  return public.bela_finalizar(p_agendamento, p_resultado);
end $$;

-- Bloquear um período ("bloqueia sexta à tarde"). Avisa se já tem cliente marcada nele.
create or replace function public.bela_bloquear(p_studio uuid, p_dia date, p_inicio text, p_fim text, p_motivo text default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare s public.studios; v_ini timestamptz; v_fim timestamptz; v_id uuid;
begin
  if not public.bela__eh_servidor() then raise exception 'sem_permissao' using errcode = '42501'; end if;
  select * into s from public.studios where id = p_studio;
  if not found then return public.bela__erro('nao_encontrado'); end if;
  begin
    v_ini := (p_dia + coalesce(nullif(p_inicio, ''), '00:00')::time) at time zone s.timezone;
    v_fim := (p_dia + coalesce(nullif(p_fim, ''), '23:59')::time) at time zone s.timezone;
  exception when others then
    return public.bela__erro('hora_invalida', jsonb_build_object('dica', 'use HH:MM'));
  end;
  if v_fim <= v_ini then return public.bela__erro('periodo_invalido'); end if;
  insert into public.bloqueios (studio_id, inicio, fim, motivo)
  values (p_studio, v_ini, v_fim, nullif(trim(p_motivo), ''))
  returning id into v_id;
  return jsonb_build_object('ok', true, 'bloqueio_id', v_id,
    'periodo', public.bela__fmt(v_ini, s.timezone) || ' até ' || to_char(v_fim at time zone s.timezone, 'HH24:MI'),
    'clientes_no_periodo', coalesce((
      select jsonb_agg(public.bela__ag_json(a.id) order by a.inicio) from public.agendamentos a
      where a.studio_id = p_studio and a.status in ('pendente_sinal','agendado','confirmado')
        and tstzrange(a.inicio, a.fim) && tstzrange(v_ini, v_fim)), '[]'::jsonb));
end $$;

create or replace function public.bela_central_desbloquear(p_studio uuid, p_bloqueio uuid)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.bela__eh_servidor() then raise exception 'sem_permissao' using errcode = '42501'; end if;
  delete from public.bloqueios where id = p_bloqueio and studio_id = p_studio;
  if not found then return public.bela__erro('nao_encontrado'); end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.bela_central_pausar(p_studio uuid, p_pausar boolean)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.bela__eh_servidor() then raise exception 'sem_permissao' using errcode = '42501'; end if;
  update public.studios set bela_pausada = p_pausar where id = p_studio;
  return jsonb_build_object('ok', true, 'bela_pausada', p_pausar);
end $$;

create or replace function public.bela_lista_espera_ver(p_studio uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s public.studios;
begin
  if not public.bela__eh_servidor() then raise exception 'sem_permissao' using errcode = '42501'; end if;
  select * into s from public.studios where id = p_studio;
  return jsonb_build_object('ok', true, 'lista', coalesce((
    select jsonb_agg(jsonb_build_object('cliente', c.nome, 'telefone', c.telefone, 'servico', sv.nome,
                                        'dia', to_char(l.dia, 'DD/MM'), 'turno', l.turno, 'status', l.status,
                                        'oferta', case when l.oferta_inicio is not null
                                                       then public.bela__fmt(l.oferta_inicio, s.timezone) end)
                     order by l.dia, l.created_at)
    from public.lista_espera l
    join public.clientes c on c.id = l.cliente_id
    join public.servicos sv on sv.id = l.servico_id
    where l.studio_id = p_studio and l.status in ('aguardando','oferecido')
      and l.dia >= (now() at time zone s.timezone)::date), '[]'::jsonb));
end $$;

-- ---------------------------------------------------------------------
-- Permissões: tudo daqui é só do servidor
-- ---------------------------------------------------------------------
do $$
declare f text;
begin
  foreach f in array array[
    'public.bela__tel_variantes(text)',
    'public.bela__primeiro_nome(text)',
    'public.bela__estilo(public.studios)',
    'public.bela__item_cliente(public.studios, text, uuid, uuid, jsonb)',
    'public.bela__item_pro(public.studios, text, jsonb)',
    'public.bela__oferta_item(uuid, timestamptz)',
    'public.bela__ag_do_studio(uuid, uuid)',
    'public.bela_rotina_coletar()',
    'public.bela_rotina_vaga(uuid, timestamptz)',
    'public.bela_envio_registrar(jsonb, boolean, text, text)',
    'public.bela_cliente_contexto(uuid, text)',
    'public.bela_central_agenda(uuid, date, date)',
    'public.bela_central_cancelar(uuid, uuid, text)',
    'public.bela_central_remarcar(uuid, uuid, timestamptz)',
    'public.bela_central_finalizar(uuid, uuid, text)',
    'public.bela_bloquear(uuid, date, text, text, text)',
    'public.bela_central_desbloquear(uuid, uuid)',
    'public.bela_central_pausar(uuid, boolean)',
    'public.bela_lista_espera_ver(uuid)'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

-- >>>>> supabase/migrations/20261205000002_whatsapp.sql
-- =====================================================================
-- Bela — conexão do WhatsApp pelo painel (edge function bela-whatsapp)
-- A chave de cada instância da Evolution fica numa tabela que só o servidor lê.
-- O webhook da Evolution manda essa chave em toda mensagem ("apikey"): o n8n confere
-- se ela bate com a da instância, para mensagem de uma instância nunca cair em outro studio.
-- =====================================================================

create table if not exists public.studio_segredos (
  studio_id uuid primary key references public.studios(id) on delete cascade,
  evolution_token text not null,
  updated_at timestamptz not null default now()
);
alter table public.studio_segredos enable row level security;  -- sem policies: ninguém pela API do painel
revoke all on public.studio_segredos from anon, authenticated;
grant all on public.studio_segredos to service_role;

-- bela_config (n8n, pela instância) passa a trazer a chave da instância para o n8n conferir
create or replace function public.bela_config(p_instance text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_id uuid;
begin
  select id into v_id from public.studios where evolution_instance = p_instance;
  if v_id is null then return null; end if;
  perform public.bela__autoriza(v_id, false);
  return public.bela__config_json(v_id) || jsonb_build_object(
    'evolution_token', (select evolution_token from public.studio_segredos where studio_id = v_id));
end $$;

-- Evento connection.update da Evolution (pelo n8n): mantém o status do painel em dia
create or replace function public.bela_evolution_status(p_instance text, p_estado text, p_token text default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare s public.studios; v_token text; v_status text;
begin
  if not public.bela__eh_servidor() then raise exception 'sem_permissao' using errcode = '42501'; end if;
  select * into s from public.studios where evolution_instance = p_instance;
  if not found then return public.bela__erro('nao_encontrado'); end if;
  select evolution_token into v_token from public.studio_segredos where studio_id = s.id;
  if v_token is not null and coalesce(p_token, '') <> v_token then return public.bela__erro('chave_invalida'); end if;
  v_status := case lower(coalesce(p_estado, ''))
                when 'open' then 'conectado'
                when 'connecting' then 'aguardando'
                else 'desconectado' end;
  update public.studios set evolution_status = v_status where id = s.id and evolution_status is distinct from v_status;
  return jsonb_build_object('ok', true, 'evolution_status', v_status);
end $$;

revoke execute on function public.bela_evolution_status(text, text, text) from public, anon, authenticated;
grant execute on function public.bela_evolution_status(text, text, text) to service_role;

-- >>>>> configuração
insert into public.config_sistema (chave, valor) values
  ('supabase_url', 'https://paoaebcxucoqbfhrytip.supabase.co'),
  ('trial_dias', '7')
on conflict (chave) do update set valor = excluded.valor;
-- Depois, com os seus valores (rotinas, lista de espera e "Testar a Bela" dependem disso):
-- insert into public.config_sistema (chave, valor) values
--   ('n8n_url', 'https://SEU-N8N'), ('webhook_secret', 'UMA-SENHA-LONGA')
-- on conflict (chave) do update set valor = excluded.valor;
