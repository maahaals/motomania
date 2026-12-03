-- Endurecimento: visitantes (anon) não executam nenhuma função do sistema;
-- funções de gatilho e internas não podem ser chamadas pela API.
revoke execute on all functions in schema public from public, anon;
alter default privileges in schema public revoke execute on functions from public, anon;

revoke execute on function public.tg_novo_usuario() from authenticated;
revoke execute on function public.tg_produto_saldo_inicial() from authenticated;
revoke execute on function public.tg_produto_antes_insert() from authenticated;
revoke execute on function public.tg_codigo_barras_unico() from authenticated;
revoke execute on function public.tg_set_updated_at() from authenticated;
revoke execute on function public.parametro(text) from authenticated;

-- Usadas nas regras de acesso (RLS) e pelas telas
grant execute on function public.papel_atual() to authenticated;
grant execute on function public.tem_papel(text[]) to authenticated;
grant execute on function public.usuario_ativo() to authenticated;
grant execute on function public.exigir_papel(text[]) to authenticated;
grant execute on function public.ajustar_estoque(bigint, numeric, text) to authenticated;
grant execute on function public.pesquisar_produtos(text, text, bigint, bigint, boolean, boolean, int) to authenticated;
grant execute on function public.produto_por_codigo(text) to authenticated;
grant execute on function public.f_normaliza(text) to authenticated;
grant execute on function public.f_normaliza_codigo(text) to authenticated;
