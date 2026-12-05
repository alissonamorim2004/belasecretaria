-- =====================================================================
-- Bela — rotinas (confirmação, reforço, sinal expirado, resumo, retorno,
-- lista de espera, fechar o dia), número central e "testar a Bela".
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

-- Item de aviso para a profissional (vai pelo número central)
create or replace function public.bela__item_pro(s public.studios, p_tipo text, p_dados jsonb)
returns jsonb language sql stable set search_path = public as $$
  select case when s.telefone_whatsapp is null then null else jsonb_build_object(
    'canal', 'profissional', 'tipo', p_tipo, 'studio_id', s.id, 'numero', s.telefone_whatsapp,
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
-- Número central: a profissional conversa com a Bela
-- ---------------------------------------------------------------------

-- Acha o studio pelo número de quem mandou (com e sem o 9) e devolve a config
create or replace function public.bela_central_studio(p_telefone text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_id uuid;
begin
  if not public.bela__eh_servidor() then raise exception 'sem_permissao' using errcode = '42501'; end if;
  select id into v_id from public.studios
  where public.bela__tel(telefone_whatsapp) = any(public.bela__tel_variantes(p_telefone))
    and status <> 'cancelado'
  order by created_at limit 1;
  if v_id is null then return null; end if;
  return public.bela__config_json(v_id);
end $$;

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
    'public.bela_central_studio(text)',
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
