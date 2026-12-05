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
