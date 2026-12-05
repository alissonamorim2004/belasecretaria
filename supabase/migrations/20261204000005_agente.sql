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
