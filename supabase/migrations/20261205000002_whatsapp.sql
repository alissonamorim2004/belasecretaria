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
