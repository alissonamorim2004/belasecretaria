-- Memória das conversas da Bela no Postgres (nó "Postgres Chat Memory" do n8n), no lugar do Redis.
-- O buffer de 8 s, a pausa de 12 h e o bela:sent continuam no Redis.
--
-- Fica no schema n8n, que a API do painel (PostgREST) não expõe: nenhuma profissional lê conversa de outro studio.
-- O n8n conecta com o usuário bela_n8n, que só mexe neste schema.
-- A SENHA não fica aqui (vai para o git): depois de rodar, defina com
--   alter role bela_n8n password '...';
-- e use no n8n: usuário bela_n8n.paoaebcxucoqbfhrytip, host do pooler, porta 5432.

create schema if not exists n8n;

-- Formato que o nó do n8n usa (ele roda "create table if not exists" com estas colunas)
create table if not exists n8n.bela_memoria (
  id serial primary key,
  session_id varchar(255) not null,
  message jsonb not null,
  criado_em timestamptz not null default now()
);
create index if not exists bela_memoria_sessao on n8n.bela_memoria (session_id, id);

revoke all on schema n8n from public, anon, authenticated;
revoke all on all tables in schema n8n from public, anon, authenticated;
revoke all on all sequences in schema n8n from public, anon, authenticated;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'bela_n8n') then
    create role bela_n8n login noinherit;
  end if;
end $$;

-- usage + create: o nó roda "create table if not exists" toda vez que inicia
grant usage, create on schema n8n to bela_n8n;
grant select, insert, delete on n8n.bela_memoria to bela_n8n;
grant usage, select on sequence n8n.bela_memoria_id_seq to bela_n8n;
alter role bela_n8n set search_path = n8n;

-- Apagar a conversa de uma cliente (LGPD) ou de um studio que saiu
create or replace function public.bela_apagar_memoria(p_studio uuid, p_telefone text default null)
returns integer language plpgsql volatile security definer set search_path = public as $$
declare v_inst text; v_pref text; v_n integer;
begin
  if not public.bela__eh_servidor() then raise exception 'sem_permissao' using errcode = '42501'; end if;
  select evolution_instance into v_inst from public.studios where id = p_studio;
  -- sem telefone: tudo do studio (clientes + conversa dela com a Bela); com telefone: só aquela cliente
  v_pref := 'bela:mem:' || coalesce(v_inst, '-') || ':' || coalesce(p_telefone, '');
  delete from n8n.bela_memoria
   where left(session_id, length(v_pref)) = v_pref
      or (p_telefone is null and session_id = 'bela:central:' || p_studio);
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke execute on function public.bela_apagar_memoria(uuid, text) from public, anon, authenticated;
grant execute on function public.bela_apagar_memoria(uuid, text) to service_role;
