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
