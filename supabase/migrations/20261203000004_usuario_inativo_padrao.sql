-- Segurança: usuário criado fora do sistema (ex.: cadastro público do Supabase Auth)
-- nasce INATIVO e sem privilégios. Só o primeiro usuário (dono) nasce admin ativo.
-- O administrador ativa e define o papel pela tela de Configurações.
create or replace function public.tg_novo_usuario()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_primeiro boolean := not exists (select 1 from public.perfis);
begin
  insert into public.perfis (id, nome, email, papel, ativo)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'nome', ''), split_part(coalesce(new.email, 'usuario'), '@', 1)),
    new.email,
    case when v_primeiro then 'admin' else 'balcao' end,
    v_primeiro
  );
  return new;
end;
$$;
revoke execute on function public.tg_novo_usuario() from public, anon, authenticated;
