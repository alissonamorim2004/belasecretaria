-- =====================================================================
-- 1. Cancelamentos do mês no painel (cartão "Este mês")
-- 2. Confirmação por enquete no WhatsApp: a cliente toca em "Confirmar" ou "Cancelar"
--    e o horário muda na agenda na hora, sem passar pelo agente.
-- Pode rodar mais de uma vez.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Quando o horário foi cancelado (o mês do cancelamento, não o do horário)
-- ---------------------------------------------------------------------
alter table public.agendamentos add column if not exists cancelado_em timestamptz;

-- Os já cancelados não têm a data: fica o próprio horário (ou agora, se ainda não chegou)
update public.agendamentos set cancelado_em = least(inicio, now())
where status = 'cancelado' and cancelado_em is null;

create or replace function public.bela__cancelado_em()
returns trigger language plpgsql as $$
begin
  if new.status = 'cancelado' then
    if tg_op = 'INSERT' or old.status is distinct from 'cancelado' then
      new.cancelado_em := coalesce(new.cancelado_em, now());
    end if;
  else
    new.cancelado_em := null;
  end if;
  return new;
end $$;

drop trigger if exists bela_cancelado_em on public.agendamentos;
create trigger bela_cancelado_em before insert or update of status on public.agendamentos
  for each row execute function public.bela__cancelado_em();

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
    'cancelados', (select count(*) from public.agendamentos
                   where studio_id = p_studio and status = 'cancelado'
                     and cancelado_em >= v_ini and cancelado_em < v_fim),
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

-- ---------------------------------------------------------------------
-- Id da mensagem enviada: liga o voto da enquete ao horário certo
-- ---------------------------------------------------------------------
alter table public.envios add column if not exists msg_id text;
create index if not exists envios_msg_id on public.envios (studio_id, msg_id) where msg_id is not null;

drop function if exists public.bela_envio_registrar(jsonb, boolean, text, text);
create or replace function public.bela_envio_registrar(
  p_item jsonb, p_ok boolean, p_erro text default null, p_texto text default null, p_msg_id text default null
) returns void language plpgsql volatile security definer set search_path = public as $$
declare
  v_tipo text := p_item->>'tipo';
  v_studio uuid := (p_item->>'studio_id')::uuid;
  v_cli uuid := nullif(p_item->>'cliente_id', '')::uuid;
  v_ag uuid := nullif(p_item->>'agendamento_id', '')::uuid;
  v_erros int;
begin
  if not public.bela__eh_servidor() then raise exception 'sem_permissao' using errcode = '42501'; end if;
  if v_tipo = 'resumo_dia' and p_ok then return; end if;  -- já registrado ao separar
  insert into public.envios (studio_id, cliente_id, agendamento_id, tipo, status, erro, texto, msg_id)
  values (v_studio, v_cli, v_ag, v_tipo, case when p_ok then 'enviado' else 'erro' end,
          case when p_ok then null else left(coalesce(p_erro, 'falha no envio'), 300) end,
          case when p_item->>'canal' = 'cliente' then p_texto end,
          case when p_ok then nullif(p_msg_id, '') end);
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
-- Voto na enquete de confirmação (n8n, bela-entrada)
-- O horário sai do id da enquete (envios.msg_id). Sem ele, vale o próximo horário
-- da cliente que recebeu confirmação ou reforço.
-- acao: confirmado, cancelado, ja_confirmado, ja_cancelado, sinal_pendente, passou,
--       sem_horario, ignorado (voto vazio ou opção desconhecida)
-- ---------------------------------------------------------------------
create or replace function public.bela_enquete_voto(
  p_instance text, p_token text, p_telefone text, p_enquete text, p_opcao text
) returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  s public.studios; a public.agendamentos; v_token text; v_ag uuid; v_op text; v_acao text; v_tel text;
begin
  if not public.bela__eh_servidor() then raise exception 'sem_permissao' using errcode = '42501'; end if;
  select * into s from public.studios where evolution_instance = p_instance;
  if not found then return public.bela__erro('studio_nao_encontrado'); end if;
  select evolution_token into v_token from public.studio_segredos where studio_id = s.id;
  if v_token is not null and coalesce(p_token, '') <> v_token then return public.bela__erro('token_invalido'); end if;
  if s.status not in ('teste', 'ativo') then return jsonb_build_object('ok', false, 'acao', 'ignorado'); end if;

  v_op := case when coalesce(p_opcao, '') ~* 'cancel|desmarc' then 'cancelar'
               when coalesce(p_opcao, '') ~* 'confirm' then 'confirmar' end;
  if v_op is null then return jsonb_build_object('ok', false, 'acao', 'ignorado'); end if;

  if coalesce(p_enquete, '') <> '' then
    select e.agendamento_id into v_ag from public.envios e
    where e.studio_id = s.id and e.msg_id = p_enquete and e.agendamento_id is not null
    order by e.created_at desc limit 1;
  end if;
  if v_ag is null then
    select x.id into v_ag
    from public.agendamentos x join public.clientes c on c.id = x.cliente_id
    where x.studio_id = s.id and c.telefone = any(public.bela__tel_variantes(p_telefone))
      and x.inicio > now() and x.status in ('agendado', 'confirmado', 'pendente_sinal')
      and (x.confirmacao_enviada_em is not null or x.reforco_enviado_em is not null)
    order by x.inicio limit 1;
  end if;
  if v_ag is null then return jsonb_build_object('ok', false, 'acao', 'sem_horario'); end if;

  select * into a from public.agendamentos where id = v_ag for update;
  -- quem votou é a cliente do horário (quando o número vem na mensagem)
  select c.telefone into v_tel from public.clientes c where c.id = a.cliente_id;
  if public.bela__tel(p_telefone) is not null and not (v_tel = any(public.bela__tel_variantes(p_telefone))) then
    return jsonb_build_object('ok', false, 'acao', 'sem_horario');
  end if;

  if a.status = 'cancelado' then
    v_acao := 'ja_cancelado';
  elsif a.inicio <= now() or a.status not in ('agendado', 'confirmado', 'pendente_sinal') then
    v_acao := 'passou';
  elsif v_op = 'cancelar' then
    perform public.bela_cancelar(a.id, 'cliente cancelou pela enquete de confirmação');
    v_acao := 'cancelado';
  elsif a.status = 'confirmado' then
    v_acao := 'ja_confirmado';
  elsif a.status = 'pendente_sinal' then
    v_acao := 'sinal_pendente';
  else
    perform public.bela_confirmar(a.id);
    v_acao := 'confirmado';
  end if;

  return jsonb_build_object(
    'ok', true, 'acao', v_acao, 'opcao', v_op,
    'agendamento', public.bela__ag_json(a.id),
    'nome', public.bela__primeiro_nome((select nome from public.clientes where id = a.cliente_id)),
    'estilo', public.bela__estilo(s),
    'profissional', s.telefone_whatsapp,
    'pausada', s.bela_pausada);
end $$;

revoke execute on function public.bela_envio_registrar(jsonb, boolean, text, text, text) from public, anon, authenticated;
grant execute on function public.bela_envio_registrar(jsonb, boolean, text, text, text) to service_role;
revoke execute on function public.bela_enquete_voto(text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.bela_enquete_voto(text, text, text, text, text) to service_role;
