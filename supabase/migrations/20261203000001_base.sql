-- =====================================================================
-- Motomania ERP - Fase 0: base (extensões, perfis de usuário, configurações)
-- =====================================================================

create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;
create extension if not exists unaccent with schema extensions;

-- ---------------------------------------------------------------------
-- Funções utilitárias de normalização (usadas em buscas e índices)
-- ---------------------------------------------------------------------

-- Texto em minúsculas e sem acentos. Declarada IMMUTABLE para poder ser
-- usada em colunas geradas e índices (o dicionário unaccent é fixo).
create or replace function public.f_normaliza(txt text)
returns text
language sql immutable parallel safe
set search_path = ''
as $$
  select lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(txt, '')))
$$;

-- Códigos (nº fabricante, nº original, cód. barras): só letras e números, maiúsculo.
-- "06455-KVS-901" e "06455KVS901" passam a ser iguais na busca.
create or replace function public.f_normaliza_codigo(txt text)
returns text
language sql immutable parallel safe
set search_path = ''
as $$
  select regexp_replace(upper(coalesce(txt, '')), '[^A-Z0-9]', '', 'g')
$$;

create or replace function public.tg_set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- Perfis de usuário (complementa auth.users do Supabase)
-- ---------------------------------------------------------------------
create table public.perfis (
  id          uuid primary key references auth.users (id) on delete cascade,
  nome        text not null,
  email       text,
  papel       text not null default 'balcao'
              check (papel in ('admin', 'gerente', 'balcao', 'mecanico')),
  ativo       boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create trigger perfis_updated_at before update on public.perfis
  for each row execute function public.tg_set_updated_at();

-- Papel do usuário logado (null se não houver perfil ativo)
create or replace function public.papel_atual()
returns text
language sql stable security definer
set search_path = ''
as $$
  select p.papel from public.perfis p where p.id = auth.uid() and p.ativo
$$;

create or replace function public.tem_papel(variadic papeis text[])
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce(public.papel_atual() = any (papeis), false)
$$;

create or replace function public.usuario_ativo()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.papel_atual() is not null
$$;

-- Garante que a função chamada (RPC) só é usada por quem tem um dos papéis.
create or replace function public.exigir_papel(variadic papeis text[])
returns void
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.tem_papel(variadic papeis) then
    raise exception 'Permissão negada para esta operação.' using errcode = '42501';
  end if;
end;
$$;

-- Cria o perfil automaticamente quando um usuário é criado no Supabase Auth.
-- O primeiro usuário do sistema vira administrador.
create or replace function public.tg_novo_usuario()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_papel text;
begin
  v_papel := coalesce(new.raw_user_meta_data ->> 'papel', 'balcao');
  if not exists (select 1 from public.perfis) then
    v_papel := 'admin';
  end if;
  if v_papel not in ('admin', 'gerente', 'balcao', 'mecanico') then
    v_papel := 'balcao';
  end if;

  insert into public.perfis (id, nome, email, papel)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'nome', ''), split_part(coalesce(new.email, 'usuario'), '@', 1)),
    new.email,
    v_papel
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.tg_novo_usuario();

alter table public.perfis enable row level security;

create policy perfis_select on public.perfis
  for select to authenticated
  using (id = auth.uid() or public.usuario_ativo());

create policy perfis_admin_update on public.perfis
  for update to authenticated
  using (public.tem_papel('admin'))
  with check (public.tem_papel('admin'));

-- O próprio usuário só pode alterar o nome
create policy perfis_self_update on public.perfis
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid() and papel = public.papel_atual() and ativo);

-- ---------------------------------------------------------------------
-- Configurações da loja (registro único, id = 1)
-- ---------------------------------------------------------------------
create table public.configuracoes (
  id                 smallint primary key default 1 check (id = 1),
  razao_social       text not null default 'Motomania',
  nome_fantasia      text not null default 'Motomania',
  cnpj               text,
  inscricao_estadual text,
  inscricao_municipal text,
  endereco           text,
  numero             text,
  bairro             text,
  cidade             text,
  uf                 text,
  cep                text,
  codigo_municipio_ibge text,
  telefone           text,
  whatsapp           text,
  email              text,
  logo_url           text,
  -- Parâmetros operacionais (editáveis pelo dono)
  parametros         jsonb not null default jsonb_build_object(
    'bloquear_estoque_negativo', false,
    'garantia_dias_padrao', 90,
    'validade_orcamento_dias', 7,
    'desconto_max_percentual_balcao', 10
  ),
  -- Configuração de etiquetas (modelo de folha / térmica)
  etiquetas          jsonb not null default jsonb_build_object(
    'modelo', 'A4356',
    'modo', 'a4'
  ),
  updated_at         timestamptz not null default now()
);

insert into public.configuracoes (id) values (1);

create trigger configuracoes_updated_at before update on public.configuracoes
  for each row execute function public.tg_set_updated_at();

alter table public.configuracoes enable row level security;

create policy configuracoes_select on public.configuracoes
  for select to authenticated using (public.usuario_ativo());

create policy configuracoes_update on public.configuracoes
  for update to authenticated
  using (public.tem_papel('admin', 'gerente'))
  with check (public.tem_papel('admin', 'gerente'));

create or replace function public.parametro(chave text)
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select c.parametros -> chave from public.configuracoes c where c.id = 1
$$;
