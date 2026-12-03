-- O Supabase concede EXECUTE ao "anon" por padrão em funções novas do schema public.
-- Só o orçamento público (link do WhatsApp) pode ser chamado sem login.
revoke execute on function public.pesquisar_clientes(text, int) from public, anon;
revoke execute on function public.salvar_orcamento(bigint, jsonb, jsonb) from public, anon;
revoke execute on function public.atualizar_status_orcamento(bigint, text) from public, anon;
revoke execute on function public.finalizar_venda(jsonb, jsonb, jsonb) from public, anon;
revoke execute on function public.cancelar_venda(bigint, text) from public, anon;

-- Daqui em diante, funções novas não nascem executáveis pelo anon
alter default privileges in schema public revoke execute on functions from anon;
