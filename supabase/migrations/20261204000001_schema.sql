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
