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
