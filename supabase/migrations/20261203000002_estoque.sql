-- =====================================================================
-- Motomania ERP - Fase 1: catálogo de produtos e estoque unificado
-- =====================================================================

create table public.grupos (
  id         bigint generated always as identity primary key,
  nome       text not null,
  ativo      boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index grupos_nome_uk on public.grupos (public.f_normaliza(nome));

create table public.marcas (
  id         bigint generated always as identity primary key,
  nome       text not null,
  ativo      boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index marcas_nome_uk on public.marcas (public.f_normaliza(nome));

-- Sequência usada para gerar o código de barras interno (12 dígitos, ex.: 000000003664)
create sequence public.produtos_codigo_interno_seq start 1;

create table public.produtos (
  id                 bigint generated always as identity primary key,
  descricao          text not null check (length(trim(descricao)) > 0),
  codigo_barras      text not null unique,
  numero_fabricante  text,
  numero_original    text,
  grupo_id           bigint references public.grupos (id),
  marca_id           bigint references public.marcas (id),
  aplicacao          text,           -- Utilização: modelos de motos compatíveis
  localizacao        text,           -- Ex.: P4B1, EXPOSITOR 7
  unidade            text not null default 'UN',
  preco_venda        numeric(12, 2) not null default 0 check (preco_venda >= 0),
  preco_custo        numeric(12, 4) not null default 0 check (preco_custo >= 0),
  custo_medio        numeric(12, 4) not null default 0,
  estoque_atual      numeric(12, 3) not null default 0,
  estoque_reservado  numeric(12, 3) not null default 0 check (estoque_reservado >= 0),
  estoque_minimo     numeric(12, 3) not null default 0,
  ativo              boolean not null default true,
  observacoes        text,
  -- Dados fiscais (usados na emissão de NF-e / NFC-e)
  ncm                text,
  cest               text,
  cfop               text,
  origem             smallint not null default 0 check (origem between 0 and 8),
  cst_csosn          text,
  -- Colunas normalizadas para busca rápida
  descricao_norm     text generated always as (public.f_normaliza(descricao)) stored,
  aplicacao_norm     text generated always as (public.f_normaliza(aplicacao)) stored,
  fabricante_norm    text generated always as (public.f_normaliza_codigo(numero_fabricante)) stored,
  original_norm      text generated always as (public.f_normaliza_codigo(numero_original)) stored,
  created_by         uuid default auth.uid() references auth.users (id),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create index produtos_descricao_trgm on public.produtos using gin (descricao_norm extensions.gin_trgm_ops);
create index produtos_aplicacao_trgm on public.produtos using gin (aplicacao_norm extensions.gin_trgm_ops);
create index produtos_fabricante_trgm on public.produtos using gin (fabricante_norm extensions.gin_trgm_ops);
create index produtos_original_trgm on public.produtos using gin (original_norm extensions.gin_trgm_ops);
create index produtos_grupo_idx on public.produtos (grupo_id);
create index produtos_marca_idx on public.produtos (marca_id);

-- Códigos de barras adicionais (ex.: o de fábrica + o interno antigo)
create table public.produto_codigos_barras (
  codigo     text primary key,
  produto_id bigint not null references public.produtos (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index produto_codigos_barras_produto_idx on public.produto_codigos_barras (produto_id);

-- Um código não pode existir como principal de um produto e adicional de outro
create or replace function public.tg_codigo_barras_unico()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_table_name = 'produtos' then
    new.codigo_barras := trim(new.codigo_barras);
    if exists (select 1 from public.produto_codigos_barras c
               where c.codigo = new.codigo_barras and c.produto_id <> new.id) then
      raise exception 'Código de barras % já pertence a outro produto.', new.codigo_barras
        using errcode = '23505';
    end if;
  else
    new.codigo := trim(new.codigo);
    if exists (select 1 from public.produtos p
               where p.codigo_barras = new.codigo and p.id <> new.produto_id) then
      raise exception 'Código de barras % já pertence a outro produto.', new.codigo
        using errcode = '23505';
    end if;
  end if;
  return new;
end;
$$;

-- Gera o código de barras interno quando o produto não tem código de fábrica
create or replace function public.tg_produto_antes_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_codigo text;
begin
  if new.codigo_barras is null or trim(new.codigo_barras) = '' then
    loop
      v_codigo := lpad(nextval('public.produtos_codigo_interno_seq')::text, 12, '0');
      exit when not exists (select 1 from public.produtos where codigo_barras = v_codigo)
            and not exists (select 1 from public.produto_codigos_barras where codigo = v_codigo);
    end loop;
    new.codigo_barras := v_codigo;
  end if;
  if new.custo_medio = 0 then
    new.custo_medio := new.preco_custo;
  end if;
  return new;
end;
$$;

create trigger produtos_gera_codigo before insert on public.produtos
  for each row execute function public.tg_produto_antes_insert();
create trigger produtos_codigo_unico before insert or update of codigo_barras on public.produtos
  for each row execute function public.tg_codigo_barras_unico();
create trigger produto_codigos_unico before insert or update on public.produto_codigos_barras
  for each row execute function public.tg_codigo_barras_unico();
create trigger produtos_updated_at before update on public.produtos
  for each row execute function public.tg_set_updated_at();

-- ---------------------------------------------------------------------
-- Movimentos de estoque: TODA alteração de saldo passa por aqui
-- ---------------------------------------------------------------------
create table public.movimentos_estoque (
  id              bigint generated always as identity primary key,
  produto_id      bigint not null references public.produtos (id),
  tipo            text not null check (tipo in (
                    'cadastro_inicial', 'ajuste', 'inventario',
                    'entrada_nota', 'venda', 'estorno_venda',
                    'os', 'estorno_os', 'devolucao')),
  quantidade      numeric(12, 3) not null check (quantidade <> 0),  -- + entrada / - saída
  saldo_anterior  numeric(12, 3) not null,
  saldo_posterior numeric(12, 3) not null,
  custo_unitario  numeric(12, 4),
  origem_tipo     text,          -- 'venda', 'os', 'nota_entrada', ...
  origem_id       bigint,
  observacao      text,
  usuario_id      uuid default auth.uid() references auth.users (id),
  created_at      timestamptz not null default now()
);
create index movimentos_produto_idx on public.movimentos_estoque (produto_id, created_at desc);
create index movimentos_origem_idx on public.movimentos_estoque (origem_tipo, origem_id);

-- Função interna: aplica um movimento com trava de linha (seguro para uso simultâneo
-- de balcão e oficina). Não exposta diretamente aos usuários.
create or replace function public._movimentar_estoque(
  p_produto_id   bigint,
  p_quantidade   numeric,
  p_tipo         text,
  p_custo        numeric default null,
  p_origem_tipo  text default null,
  p_origem_id    bigint default null,
  p_observacao   text default null
)
returns public.movimentos_estoque
language plpgsql security definer
set search_path = ''
as $$
declare
  v_prod  public.produtos;
  v_novo  numeric;
  v_mov   public.movimentos_estoque;
begin
  if p_quantidade is null or p_quantidade = 0 then
    raise exception 'Quantidade do movimento não pode ser zero.';
  end if;

  select * into v_prod from public.produtos where id = p_produto_id for update;
  if not found then
    raise exception 'Produto % não encontrado.', p_produto_id;
  end if;

  v_novo := v_prod.estoque_atual + p_quantidade;

  if p_quantidade < 0
     and v_novo < 0
     and coalesce((public.parametro('bloquear_estoque_negativo'))::boolean, false) then
    raise exception 'Estoque insuficiente para "%": disponível %, solicitado %.',
      v_prod.descricao, v_prod.estoque_atual, abs(p_quantidade)
      using errcode = 'P0001', hint = 'ESTOQUE_INSUFICIENTE';
  end if;

  update public.produtos
     set estoque_atual = v_novo,
         -- Custo médio ponderado nas entradas com custo informado
         custo_medio = case
           when p_quantidade > 0 and p_custo is not null and p_tipo in ('entrada_nota', 'cadastro_inicial') then
             case when v_prod.estoque_atual <= 0 or v_novo <= 0 then p_custo
                  else round(((v_prod.estoque_atual * v_prod.custo_medio) + (p_quantidade * p_custo)) / v_novo, 4)
             end
           else custo_medio end,
         preco_custo = case
           when p_quantidade > 0 and p_custo is not null and p_tipo = 'entrada_nota' then p_custo
           else preco_custo end
   where id = p_produto_id;

  insert into public.movimentos_estoque
    (produto_id, tipo, quantidade, saldo_anterior, saldo_posterior, custo_unitario,
     origem_tipo, origem_id, observacao)
  values
    (p_produto_id, p_tipo, p_quantidade, v_prod.estoque_atual, v_novo,
     coalesce(p_custo, v_prod.custo_medio), p_origem_tipo, p_origem_id, p_observacao)
  returning * into v_mov;

  return v_mov;
end;
$$;

revoke all on function public._movimentar_estoque(bigint, numeric, text, numeric, text, bigint, text) from public, anon, authenticated;

-- Reserva de peças (O.S. aguardando autorização). Disponível = atual - reservado.
create or replace function public._reservar_estoque(p_produto_id bigint, p_quantidade numeric)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  update public.produtos
     set estoque_reservado = greatest(estoque_reservado + p_quantidade, 0)
   where id = p_produto_id;
  if not found then
    raise exception 'Produto % não encontrado.', p_produto_id;
  end if;
end;
$$;

revoke all on function public._reservar_estoque(bigint, numeric) from public, anon, authenticated;

-- Saldo inicial informado no cadastro gera movimento "cadastro_inicial"
create or replace function public.tg_produto_saldo_inicial()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_qtd numeric := new.estoque_atual;
begin
  if v_qtd <> 0 then
    update public.produtos set estoque_atual = 0 where id = new.id;
    perform public._movimentar_estoque(new.id, v_qtd, 'cadastro_inicial', new.preco_custo,
                                       null, null, 'Saldo informado no cadastro');
  end if;
  return null;
end;
$$;

create trigger produtos_saldo_inicial after insert on public.produtos
  for each row execute function public.tg_produto_saldo_inicial();

-- ---------------------------------------------------------------------
-- RPC: ajuste manual / inventário (gerente e admin)
-- ---------------------------------------------------------------------
create or replace function public.ajustar_estoque(
  p_produto_id bigint,
  p_nova_quantidade numeric,
  p_motivo text
)
returns public.movimentos_estoque
language plpgsql security definer
set search_path = ''
as $$
declare
  v_atual numeric;
begin
  perform public.exigir_papel('admin', 'gerente');
  if coalesce(trim(p_motivo), '') = '' then
    raise exception 'Informe o motivo do ajuste.';
  end if;
  select estoque_atual into v_atual from public.produtos where id = p_produto_id;
  if not found then
    raise exception 'Produto % não encontrado.', p_produto_id;
  end if;
  if p_nova_quantidade = v_atual then
    raise exception 'A quantidade informada é igual ao saldo atual.';
  end if;
  return public._movimentar_estoque(p_produto_id, p_nova_quantidade - v_atual, 'ajuste',
                                    null, null, null, p_motivo);
end;
$$;

-- ---------------------------------------------------------------------
-- View de produtos para telas (com nomes de grupo/marca e disponível)
-- ---------------------------------------------------------------------
create view public.vw_produtos
with (security_invoker = true) as
select
  p.id, p.descricao, p.codigo_barras, p.numero_fabricante, p.numero_original,
  p.grupo_id, g.nome as grupo, p.marca_id, m.nome as marca,
  p.aplicacao, p.localizacao, p.unidade,
  p.preco_venda, p.preco_custo, p.custo_medio,
  p.estoque_atual, p.estoque_reservado,
  (p.estoque_atual - p.estoque_reservado) as estoque_disponivel,
  p.estoque_minimo, p.ativo, p.observacoes,
  p.ncm, p.cest, p.cfop, p.origem, p.cst_csosn,
  p.created_at, p.updated_at
from public.produtos p
left join public.grupos g on g.id = p.grupo_id
left join public.marcas m on m.id = p.marca_id;

-- ---------------------------------------------------------------------
-- Localizar por código de barras (bipe) - principal ou adicional
-- ---------------------------------------------------------------------
create or replace function public.produto_por_codigo(p_codigo text)
returns setof public.vw_produtos
language sql stable
set search_path = ''
as $$
  select v.* from public.vw_produtos v
   where v.codigo_barras = trim(p_codigo)
  union all
  select v.* from public.vw_produtos v
   join public.produto_codigos_barras c on c.produto_id = v.id
   where c.codigo = trim(p_codigo)
  limit 1
$$;

-- ---------------------------------------------------------------------
-- Pesquisa avançada de produtos
--  p_criterio: 'geral' | 'descricao_exata' | 'descricao_parcial' | 'utilizacao'
--              | 'numero_original' | 'numero_fabricante' | 'codigo_barras'
--  - descricao_exata: a frase digitada aparece exatamente nessa ordem
--                     (os que começam com ela aparecem primeiro)
--  - descricao_parcial: todas as palavras digitadas aparecem, em qualquer ordem
--  - geral: código de barras, nº fabricante/original ou palavras da descrição
-- ---------------------------------------------------------------------
create or replace function public.pesquisar_produtos(
  p_termo          text default '',
  p_criterio       text default 'geral',
  p_grupo_id       bigint default null,
  p_marca_id       bigint default null,
  p_somente_ativos boolean default true,
  p_somente_com_estoque boolean default false,
  p_limite         int default 200
)
returns setof public.vw_produtos
language plpgsql stable
set search_path = ''
as $$
declare
  v_txt    text := public.f_normaliza(trim(coalesce(p_termo, '')));
  v_cod    text := public.f_normaliza_codigo(p_termo);
  v_raw    text := trim(coalesce(p_termo, ''));
  v_words  text[];
begin
  v_words := array_remove(regexp_split_to_array(v_txt, '\s+'), '');

  return query
  select v.*
    from public.vw_produtos v
    join public.produtos p on p.id = v.id
   where (not p_somente_ativos or p.ativo)
     and (not p_somente_com_estoque or p.estoque_atual > 0)
     and (p_grupo_id is null or p.grupo_id = p_grupo_id)
     and (p_marca_id is null or p.marca_id = p_marca_id)
     and (
       v_txt = ''
       or case p_criterio
         when 'descricao_exata' then
           p.descricao_norm like '%' || v_txt || '%'
         when 'descricao_parcial' then
           not exists (select 1 from unnest(v_words) w where p.descricao_norm not like '%' || w || '%')
         when 'utilizacao' then
           not exists (select 1 from unnest(v_words) w where p.aplicacao_norm not like '%' || w || '%')
         when 'numero_original' then
           v_cod <> '' and p.original_norm like '%' || v_cod || '%'
         when 'numero_fabricante' then
           v_cod <> '' and p.fabricante_norm like '%' || v_cod || '%'
         when 'codigo_barras' then
           p.codigo_barras = v_raw
           or exists (select 1 from public.produto_codigos_barras c where c.produto_id = p.id and c.codigo = v_raw)
         else -- geral
           p.codigo_barras = v_raw
           or exists (select 1 from public.produto_codigos_barras c where c.produto_id = p.id and c.codigo = v_raw)
           or (length(v_cod) >= 3 and (p.fabricante_norm like '%' || v_cod || '%' or p.original_norm like '%' || v_cod || '%'))
           or not exists (select 1 from unnest(v_words) w where p.descricao_norm not like '%' || w || '%')
       end
     )
   order by
     (p.codigo_barras = v_raw) desc,
     (v_txt <> '' and p.descricao_norm like v_txt || '%') desc,
     extensions.similarity(p.descricao_norm, v_txt) desc,
     p.descricao_norm
   limit greatest(1, least(coalesce(p_limite, 200), 1000));
end;
$$;

-- ---------------------------------------------------------------------
-- Segurança (RLS + privilégios por coluna)
-- ---------------------------------------------------------------------
alter table public.grupos enable row level security;
alter table public.marcas enable row level security;
alter table public.produtos enable row level security;
alter table public.produto_codigos_barras enable row level security;
alter table public.movimentos_estoque enable row level security;

create policy grupos_select on public.grupos for select to authenticated using (public.usuario_ativo());
create policy grupos_write on public.grupos for insert to authenticated with check (public.tem_papel('admin', 'gerente', 'balcao'));
create policy grupos_update on public.grupos for update to authenticated using (public.tem_papel('admin', 'gerente', 'balcao'));

create policy marcas_select on public.marcas for select to authenticated using (public.usuario_ativo());
create policy marcas_write on public.marcas for insert to authenticated with check (public.tem_papel('admin', 'gerente', 'balcao'));
create policy marcas_update on public.marcas for update to authenticated using (public.tem_papel('admin', 'gerente', 'balcao'));

create policy produtos_select on public.produtos for select to authenticated using (public.usuario_ativo());
create policy produtos_insert on public.produtos for insert to authenticated with check (public.tem_papel('admin', 'gerente', 'balcao'));
create policy produtos_update on public.produtos for update to authenticated using (public.tem_papel('admin', 'gerente', 'balcao'));

create policy pcb_select on public.produto_codigos_barras for select to authenticated using (public.usuario_ativo());
create policy pcb_insert on public.produto_codigos_barras for insert to authenticated with check (public.tem_papel('admin', 'gerente', 'balcao'));
create policy pcb_delete on public.produto_codigos_barras for delete to authenticated using (public.tem_papel('admin', 'gerente'));

create policy movimentos_select on public.movimentos_estoque for select to authenticated using (public.usuario_ativo());
-- Movimentos são gravados apenas pelas funções do sistema (sem insert/update/delete direto)

-- Saldo, reservas e custo médio NUNCA são alterados direto pela tela:
revoke insert, update, delete on public.produtos from anon, authenticated;
grant insert (descricao, codigo_barras, numero_fabricante, numero_original, grupo_id, marca_id,
              aplicacao, localizacao, unidade, preco_venda, preco_custo, estoque_atual,
              estoque_minimo, ativo, observacoes, ncm, cest, cfop, origem, cst_csosn)
  on public.produtos to authenticated;
grant update (descricao, codigo_barras, numero_fabricante, numero_original, grupo_id, marca_id,
              aplicacao, localizacao, unidade, preco_venda, preco_custo,
              estoque_minimo, ativo, observacoes, ncm, cest, cfop, origem, cst_csosn)
  on public.produtos to authenticated;
revoke insert, update, delete on public.movimentos_estoque from anon, authenticated;

-- Tempo real (Supabase Realtime): saldo atualizado em todas as telas abertas
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.produtos;
  end if;
end $$;
