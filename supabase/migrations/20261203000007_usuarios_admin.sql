-- =====================================================================
-- Gestão de usuários pelo administrador, direto no banco
-- (dispensa a chave service_role no servidor da aplicação)
-- =====================================================================
create extension if not exists pgcrypto with schema extensions;

create or replace function public.admin_criar_usuario(p_email text, p_senha text, p_nome text, p_papel text)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id    uuid := gen_random_uuid();
  v_email text := lower(trim(coalesce(p_email, '')));
  v_nome  text := trim(coalesce(p_nome, ''));
begin
  perform public.exigir_papel('admin');
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'E-mail inválido.';
  end if;
  if v_nome = '' then
    raise exception 'Informe o nome.';
  end if;
  if length(coalesce(p_senha, '')) < 6 then
    raise exception 'A senha precisa ter ao menos 6 caracteres.';
  end if;
  if p_papel not in ('admin', 'gerente', 'balcao', 'mecanico') then
    raise exception 'Papel inválido.';
  end if;
  if exists (select 1 from auth.users u where lower(u.email) = v_email) then
    raise exception 'Já existe um usuário com o e-mail %.', v_email;
  end if;

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                          confirmation_token, recovery_token, email_change_token_new, email_change)
  values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email,
          extensions.crypt(p_senha, extensions.gen_salt('bf')), now(),
          '{"provider":"email","providers":["email"]}'::jsonb, jsonb_build_object('nome', v_nome), now(), now(),
          '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), v_id, v_id::text,
          jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true),
          'email', now(), now(), now());

  -- o gatilho cria o perfil inativo; o administrador já define papel e ativa
  update public.perfis set nome = v_nome, papel = p_papel, ativo = true where id = v_id;
  return v_id;
end;
$$;

create or replace function public.admin_redefinir_senha(p_id uuid, p_senha text)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.exigir_papel('admin');
  if length(coalesce(p_senha, '')) < 6 then
    raise exception 'A senha precisa ter ao menos 6 caracteres.';
  end if;
  update auth.users
     set encrypted_password = extensions.crypt(p_senha, extensions.gen_salt('bf')), updated_at = now()
   where id = p_id;
  if not found then
    raise exception 'Usuário não encontrado.';
  end if;
end;
$$;

revoke execute on function public.admin_criar_usuario(text, text, text, text) from public, anon;
revoke execute on function public.admin_redefinir_senha(uuid, text) from public, anon;
grant execute on function public.admin_criar_usuario(text, text, text, text) to authenticated;
grant execute on function public.admin_redefinir_senha(uuid, text) to authenticated;
