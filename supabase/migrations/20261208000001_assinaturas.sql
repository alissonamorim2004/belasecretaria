-- =====================================================================
-- Bela — assinaturas pagas na Zuptos e teste que vence de verdade.
--
-- * Quem cria conta no painel continua ganhando o teste (trial_dias, hoje 7).
--   Quando trial_ate passa, o studio vira 'vencido': a Bela para de atender e
--   as rotinas param (o pg_cron confere a cada 15 min).
-- * A Zuptos avisa o n8n (fluxo bela-zuptos), que chama bela_assinatura_evento.
--   O pagamento liga à conta pelo E-MAIL da compra = e-mail do login no painel.
--     aprovada            → assinatura 'ativa'; studio vira 'ativo'
--                           (se ainda está 'configurando', vira 'ativo' no "Ativar")
--     recusada/atrasada   → assinatura 'atrasada'; studio 'ativo' vira 'pausado'
--     cancelada/reembolso/chargeback → assinatura encerrada; studio vira 'cancelado'
-- * Todo evento recebido fica guardado (assinatura_eventos), inclusive os que
--   não foram entendidos, para conferir o formato que a Zuptos manda.
-- =====================================================================

-- Novo status do studio: teste encerrado sem assinatura
alter table public.studios drop constraint if exists studios_status_check;
alter table public.studios add constraint studios_status_check
  check (status in ('configurando','teste','vencido','ativo','pausado','cancelado'));

-- ---------------------------------------------------------------------
-- Tabelas (só o servidor lê e escreve; o painel não enxerga)
-- ---------------------------------------------------------------------
create table if not exists public.assinaturas (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  nome text,
  telefone text,
  status text not null check (status in ('ativa','atrasada','cancelada','reembolsada','chargeback')),
  ref text,                  -- id da venda/assinatura na Zuptos (o último que chegou)
  produto text,
  valor numeric(10,2),
  ultimo_evento text,
  ultimo_evento_em timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create unique index if not exists assinaturas_email_un on public.assinaturas (lower(email));

create table if not exists public.assinatura_eventos (
  id uuid primary key default gen_random_uuid(),
  tipo text not null,        -- aprovada, recusada, cancelada, reembolsada, chargeback, pendente, desconhecido
  email text,
  ref text,                  -- id da venda/assinatura, se veio
  hash text not null unique, -- md5 do corpo: a Zuptos reenviando o MESMO aviso não é processada duas vezes
  acao text,                 -- o que o banco fez (para conferência)
  bruto jsonb not null,      -- o corpo exatamente como a Zuptos mandou
  created_at timestamptz not null default now()
);
create index if not exists assinatura_eventos_data on public.assinatura_eventos (created_at desc);

alter table public.assinaturas enable row level security;
alter table public.assinatura_eventos enable row level security;
revoke all on public.assinaturas, public.assinatura_eventos from public, anon, authenticated;
grant all on public.assinaturas, public.assinatura_eventos to service_role;

-- Admin da Nexla pode ler (para a futura rota /admin)
drop policy if exists assinaturas_admin on public.assinaturas;
create policy assinaturas_admin on public.assinaturas for select using (public.bela_is_admin());
drop policy if exists assinatura_eventos_admin on public.assinatura_eventos;
create policy assinatura_eventos_admin on public.assinatura_eventos for select using (public.bela_is_admin());

-- ---------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------

-- A dona do studio tem assinatura paga em dia?
create or replace function public.bela__assinatura_ativa(p_owner uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.assinaturas a join auth.users u on lower(u.email) = lower(a.email)
    where u.id = p_owner and a.status = 'ativa');
$$;

-- Teste vencido: 'teste' com trial_ate antes de hoje (no fuso do studio) vira 'vencido'
create or replace function public.bela_vencer_testes()
returns int language plpgsql volatile security definer set search_path = public as $$
declare n int;
begin
  update public.studios s
    set status = 'vencido'
    where s.status = 'teste' and s.trial_ate is not null
      and s.trial_ate < (now() at time zone s.timezone)::date
      and not public.bela__assinatura_ativa(s.owner_id);
  get diagnostics n = row_count;
  -- quem pagou durante o teste e ainda está como 'teste' vira 'ativo'
  update public.studios s set status = 'ativo'
    where s.status = 'teste' and public.bela__assinatura_ativa(s.owner_id);
  return n;
end $$;

-- ---------------------------------------------------------------------
-- "Ativar a Bela" (fim do assistente): com assinatura paga vai direto para 'ativo',
-- sem pagamento ganha o teste de trial_dias.
-- ---------------------------------------------------------------------
create or replace function public.bela_ativar(p_studio uuid)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare s public.studios;
begin
  perform public.bela__autoriza(p_studio);
  select * into s from public.studios where id = p_studio for update;
  if s.status = 'configurando' then
    if public.bela__assinatura_ativa(s.owner_id) then
      update public.studios
        set status = 'ativo', onboarding_fim = coalesce(onboarding_fim, now())
        where id = p_studio
        returning * into s;
    else
      update public.studios
        set status = 'teste',
            trial_ate = (now() at time zone timezone)::date
                        + coalesce(public.bela__cfg('trial_dias')::int, 7),
            onboarding_fim = coalesce(onboarding_fim, now())
        where id = p_studio
        returning * into s;
    end if;
  end if;
  return jsonb_build_object('ok', true, 'status', s.status, 'trial_ate', s.trial_ate);
end $$;

-- ---------------------------------------------------------------------
-- Evento da Zuptos (o n8n já traduziu o tipo e achou e-mail, nome, telefone, id)
-- ---------------------------------------------------------------------
create or replace function public.bela_assinatura_evento(
  p_tipo text, p_email text, p_nome text, p_telefone text,
  p_ref text, p_produto text, p_valor numeric, p_bruto jsonb
) returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_tipo text := lower(coalesce(nullif(trim(p_tipo), ''), 'desconhecido'));
  v_email text := lower(nullif(trim(p_email), ''));
  v_hash text := md5(coalesce(p_bruto, '{}'::jsonb)::text);
  v_evento uuid;
  v_status text;
  v_owner uuid;
  s public.studios;
  v_acao text;
begin
  if not public.bela__eh_servidor() then raise exception 'sem_permissao' using errcode = '42501'; end if;

  -- guarda o evento; o mesmo aviso reenviado (corpo idêntico) não é processado de novo.
  -- Os efeitos são idempotentes (só mudam status), então um reenvio com corpo diferente não faz mal.
  insert into public.assinatura_eventos (tipo, email, ref, hash, bruto)
    values (v_tipo, v_email, nullif(trim(p_ref), ''), v_hash, coalesce(p_bruto, '{}'::jsonb))
    on conflict (hash) do nothing
    returning id into v_evento;
  if v_evento is null then
    return jsonb_build_object('ok', true, 'acao', 'duplicado');
  end if;

  v_status := case v_tipo
    when 'aprovada' then 'ativa'
    when 'recusada' then 'atrasada'
    when 'cancelada' then 'cancelada'
    when 'reembolsada' then 'reembolsada'
    when 'chargeback' then 'chargeback'
    else null end;

  if v_status is null or v_email is null then
    v_acao := case when v_email is null then 'sem_email' else 'ignorado_' || v_tipo end;
    update public.assinatura_eventos set acao = v_acao where id = v_evento;
    return jsonb_build_object('ok', true, 'acao', v_acao);
  end if;

  -- Recusa sem assinatura anterior = cartão recusado na primeira compra: só registra
  if v_status = 'atrasada' and not exists (select 1 from public.assinaturas where lower(email) = v_email) then
    update public.assinatura_eventos set acao = 'recusada_sem_assinatura' where id = v_evento;
    return jsonb_build_object('ok', true, 'acao', 'recusada_sem_assinatura');
  end if;

  insert into public.assinaturas (email, nome, telefone, status, ref, produto, valor, ultimo_evento, ultimo_evento_em)
    values (v_email, nullif(trim(p_nome), ''), nullif(trim(p_telefone), ''), v_status,
            nullif(trim(p_ref), ''), nullif(trim(p_produto), ''), p_valor, v_tipo, now())
    on conflict (lower(email)) do update set
      status = excluded.status,
      nome = coalesce(excluded.nome, assinaturas.nome),
      telefone = coalesce(excluded.telefone, assinaturas.telefone),
      ref = coalesce(excluded.ref, assinaturas.ref),
      produto = coalesce(excluded.produto, assinaturas.produto),
      valor = coalesce(excluded.valor, assinaturas.valor),
      ultimo_evento = excluded.ultimo_evento,
      ultimo_evento_em = now();

  -- Studio da compradora (pelo e-mail do login)
  select id into v_owner from auth.users where lower(email) = v_email;
  if v_owner is not null then
    select * into s from public.studios where owner_id = v_owner for update;
  end if;

  if s.id is null then
    v_acao := 'assinatura_' || v_status || '_sem_conta';
  elsif v_status = 'ativa' then
    if s.status in ('teste','vencido','pausado','cancelado') then
      update public.studios set status = 'ativo' where id = s.id;
      v_acao := 'studio_ativado';
    else
      v_acao := 'studio_' || s.status;  -- 'configurando' vira 'ativo' quando ela clicar em Ativar
    end if;
  elsif v_status = 'atrasada' then
    if s.status = 'ativo' then
      update public.studios set status = 'pausado' where id = s.id;
      v_acao := 'studio_pausado';
    else
      v_acao := 'studio_' || s.status;
    end if;
  else -- cancelada, reembolsada, chargeback
    if s.status in ('teste','vencido','ativo','pausado') then
      update public.studios set status = 'cancelado' where id = s.id;
      v_acao := 'studio_cancelado';
    else
      v_acao := 'studio_' || s.status;
    end if;
  end if;

  update public.assinatura_eventos set acao = v_acao where id = v_evento;
  return jsonb_build_object('ok', true, 'acao', v_acao, 'studio', s.nome_studio, 'email', v_email);
end $$;

-- Só o servidor (n8n com service role e o pg_cron)
revoke execute on function
  public.bela__assinatura_ativa(uuid),
  public.bela_vencer_testes(),
  public.bela_assinatura_evento(text, text, text, text, text, text, numeric, jsonb)
from public, anon, authenticated;
grant execute on function
  public.bela__assinatura_ativa(uuid),
  public.bela_vencer_testes(),
  public.bela_assinatura_evento(text, text, text, text, text, text, numeric, jsonb)
to service_role;

-- ---------------------------------------------------------------------
-- Relógio: vence os testes a cada 15 min (não depende do n8n)
-- ---------------------------------------------------------------------
create extension if not exists pg_cron;
select cron.unschedule(jobid) from cron.job where jobname = 'bela_vencer_testes';
select cron.schedule('bela_vencer_testes', '*/15 * * * *', 'select public.bela_vencer_testes()');
