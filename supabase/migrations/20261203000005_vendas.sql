-- =====================================================================
-- Motomania ERP - Fase 3: clientes, vendas, venda direta e orçamentos
-- =====================================================================

-- ---------------------------------------------------------------------
-- Clientes (dados completos para emissão de nota)
-- ---------------------------------------------------------------------
create table public.clientes (
  id                    bigint generated always as identity primary key,
  tipo_pessoa           char(1) not null default 'F' check (tipo_pessoa in ('F', 'J')),
  nome                  text not null check (length(trim(nome)) > 0),
  nome_fantasia         text,
  cpf_cnpj              text,          -- somente dígitos
  rg_ie                 text,
  email                 text,
  telefone              text,
  celular               text,          -- WhatsApp
  cep                   text,
  endereco              text,
  numero                text,
  complemento           text,
  bairro                text,
  cidade                text,
  uf                    char(2),
  codigo_municipio_ibge text,
  data_nascimento       date,
  observacoes           text,
  ativo                 boolean not null default true,
  nome_norm             text generated always as (public.f_normaliza(nome || ' ' || coalesce(nome_fantasia, ''))) stored,
  fones_digitos         text generated always as (regexp_replace(coalesce(celular, '') || ' ' || coalesce(telefone, ''), '[^0-9 ]', '', 'g')) stored,
  created_by            uuid default auth.uid() references auth.users (id),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

create unique index clientes_cpf_cnpj_uk on public.clientes (cpf_cnpj) where cpf_cnpj is not null;
create index clientes_nome_trgm on public.clientes using gin (nome_norm extensions.gin_trgm_ops);
create index clientes_fones_trgm on public.clientes using gin (fones_digitos extensions.gin_trgm_ops);

create or replace function public.tg_cliente_normaliza()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.cpf_cnpj := nullif(regexp_replace(coalesce(new.cpf_cnpj, ''), '\D', '', 'g'), '');
  new.cep := nullif(regexp_replace(coalesce(new.cep, ''), '\D', '', 'g'), '');
  new.uf := nullif(upper(trim(coalesce(new.uf, ''))), '');
  new.nome := trim(new.nome);
  if new.cpf_cnpj is not null and length(new.cpf_cnpj) not in (11, 14) then
    raise exception 'CPF/CNPJ inválido: informe 11 (CPF) ou 14 (CNPJ) dígitos.';
  end if;
  if new.cpf_cnpj is not null then
    new.tipo_pessoa := case when length(new.cpf_cnpj) = 14 then 'J' else 'F' end;
  end if;
  return new;
end;
$$;

create trigger clientes_normaliza before insert or update on public.clientes
  for each row execute function public.tg_cliente_normaliza();
create trigger clientes_updated_at before update on public.clientes
  for each row execute function public.tg_set_updated_at();

create or replace function public.pesquisar_clientes(p_termo text default '', p_limite int default 50)
returns setof public.clientes
language plpgsql stable
set search_path = ''
as $$
declare
  v_txt   text := public.f_normaliza(trim(coalesce(p_termo, '')));
  v_dig   text := regexp_replace(coalesce(p_termo, ''), '\D', '', 'g');
  v_words text[] := array_remove(regexp_split_to_array(public.f_normaliza(trim(coalesce(p_termo, ''))), '\s+'), '');
begin
  return query
  select c.* from public.clientes c
   where c.ativo
     and (
       v_txt = ''
       or not exists (select 1 from unnest(v_words) w where c.nome_norm not like '%' || w || '%')
       or (length(v_dig) >= 4 and (c.cpf_cnpj like v_dig || '%' or replace(c.fones_digitos, ' ', '') like '%' || v_dig || '%'))
     )
   order by (v_txt <> '' and c.nome_norm like v_txt || '%') desc, c.nome
   limit greatest(1, least(coalesce(p_limite, 50), 500));
end;
$$;

alter table public.clientes enable row level security;
create policy clientes_select on public.clientes for select to authenticated using (public.usuario_ativo());
create policy clientes_insert on public.clientes for insert to authenticated with check (public.usuario_ativo());
create policy clientes_update on public.clientes for update to authenticated using (public.usuario_ativo());
revoke delete on public.clientes from anon, authenticated;

-- ---------------------------------------------------------------------
-- Vendas e orçamentos (mesma estrutura; orçamento não mexe no estoque)
-- ---------------------------------------------------------------------
create sequence public.vendas_numero_seq start 1;
create sequence public.orcamentos_numero_seq start 1;

create table public.vendas (
  id                  bigint generated always as identity primary key,
  tipo                text not null check (tipo in ('venda', 'direta', 'orcamento')),
  numero              bigint not null,
  status              text not null check (status in (
                        'aberto', 'enviado', 'aprovado', 'recusado', 'convertido', -- orçamento
                        'finalizada', 'cancelada')),                               -- venda
  cliente_id          bigint references public.clientes (id),
  cliente_nome        text,      -- orçamento rápido sem cadastro
  cliente_telefone    text,
  vendedor_id         uuid default auth.uid() references auth.users (id),
  subtotal            numeric(12, 2) not null default 0,   -- soma de preço × quantidade
  desconto_itens      numeric(12, 2) not null default 0,
  desconto            numeric(12, 2) not null default 0 check (desconto >= 0),  -- desconto geral
  total               numeric(12, 2) not null default 0 check (total >= 0),
  observacoes         text,
  validade            date,
  orcamento_id        bigint references public.vendas (id),  -- venda gerada de um orçamento
  venda_id            bigint references public.vendas (id),  -- orçamento convertido nesta venda
  token_publico       uuid not null default gen_random_uuid() unique,
  nota_solicitada     boolean not null default false,
  finalizada_em       timestamptz,
  cancelada_em        timestamptz,
  cancelado_por       uuid references auth.users (id),
  motivo_cancelamento text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  check (tipo <> 'venda' or cliente_id is not null),
  check ((tipo = 'orcamento') = (status in ('aberto', 'enviado', 'aprovado', 'recusado', 'convertido')))
);

create unique index vendas_numero_uk on public.vendas ((tipo = 'orcamento'), numero);
create index vendas_tipo_status_idx on public.vendas (tipo, status, created_at desc);
create index vendas_cliente_idx on public.vendas (cliente_id);
create index vendas_finalizada_idx on public.vendas (finalizada_em) where status = 'finalizada';

create trigger vendas_updated_at before update on public.vendas
  for each row execute function public.tg_set_updated_at();

create table public.venda_itens (
  id              bigint generated always as identity primary key,
  venda_id        bigint not null references public.vendas (id) on delete cascade,
  ordem           int not null,
  produto_id      bigint not null references public.produtos (id),
  descricao       text not null,
  codigo_barras   text,
  numero_fabricante text,
  unidade         text not null default 'UN',
  quantidade      numeric(12, 3) not null check (quantidade > 0),
  preco_unitario  numeric(12, 2) not null check (preco_unitario >= 0),
  desconto        numeric(12, 2) not null default 0 check (desconto >= 0),
  total           numeric(12, 2) not null check (total >= 0),
  custo_unitario  numeric(12, 4) not null default 0   -- custo médio no momento (DRE)
);
create index venda_itens_venda_idx on public.venda_itens (venda_id, ordem);
create index venda_itens_produto_idx on public.venda_itens (produto_id);

create table public.venda_pagamentos (
  id         bigint generated always as identity primary key,
  venda_id   bigint not null references public.vendas (id) on delete cascade,
  forma      text not null check (forma in ('dinheiro', 'pix', 'debito', 'credito', 'boleto', 'outro')),
  valor      numeric(12, 2) not null check (valor > 0),
  parcelas   smallint not null default 1 check (parcelas between 1 and 24),
  created_at timestamptz not null default now()
);
create index venda_pagamentos_venda_idx on public.venda_pagamentos (venda_id);

alter table public.vendas enable row level security;
alter table public.venda_itens enable row level security;
alter table public.venda_pagamentos enable row level security;
create policy vendas_select on public.vendas for select to authenticated using (public.usuario_ativo());
create policy venda_itens_select on public.venda_itens for select to authenticated using (public.usuario_ativo());
create policy venda_pagamentos_select on public.venda_pagamentos for select to authenticated using (public.usuario_ativo());
-- Gravação somente pelas funções abaixo
revoke insert, update, delete on public.vendas, public.venda_itens, public.venda_pagamentos from anon, authenticated;

-- ---------------------------------------------------------------------
-- Funções internas
-- ---------------------------------------------------------------------

-- Grava os itens com preço do cadastro (ou o preço combinado no orçamento de origem)
create or replace function public._gravar_itens(p_venda_id bigint, p_itens jsonb, p_precos_de bigint default null)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  r       record;
  v_prod  public.produtos;
  v_preco numeric;
  v_bruto numeric;
  v_desc  numeric;
  v_ordem int := 0;
begin
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
    raise exception 'Inclua ao menos um item.';
  end if;

  delete from public.venda_itens where venda_id = p_venda_id;

  for r in select * from jsonb_to_recordset(p_itens) as x(produto_id bigint, quantidade numeric, desconto numeric)
  loop
    v_ordem := v_ordem + 1;
    select * into v_prod from public.produtos where id = r.produto_id;
    if not found then
      raise exception 'Produto % não encontrado.', r.produto_id;
    end if;
    if coalesce(r.quantidade, 0) <= 0 then
      raise exception 'Quantidade inválida para "%".', v_prod.descricao;
    end if;

    v_preco := null;
    if p_precos_de is not null then
      select i.preco_unitario into v_preco
        from public.venda_itens i
       where i.venda_id = p_precos_de and i.produto_id = r.produto_id
       order by i.ordem limit 1;
    end if;
    v_preco := coalesce(v_preco, v_prod.preco_venda);
    v_bruto := round(v_preco * r.quantidade, 2);
    v_desc  := round(greatest(coalesce(r.desconto, 0), 0), 2);
    if v_desc > v_bruto then
      raise exception 'Desconto maior que o valor do item "%".', v_prod.descricao;
    end if;

    insert into public.venda_itens
      (venda_id, ordem, produto_id, descricao, codigo_barras, numero_fabricante, unidade,
       quantidade, preco_unitario, desconto, total, custo_unitario)
    values
      (p_venda_id, v_ordem, v_prod.id, v_prod.descricao, v_prod.codigo_barras, v_prod.numero_fabricante, v_prod.unidade,
       r.quantidade, v_preco, v_desc, v_bruto - v_desc, v_prod.custo_medio);
  end loop;
end;
$$;

-- Recalcula os totais e aplica o limite de desconto do balcão
create or replace function public._totalizar_venda(p_venda_id bigint, p_desconto numeric)
returns public.vendas
language plpgsql security definer
set search_path = ''
as $$
declare
  v_sub   numeric;
  v_ditem numeric;
  v_desc  numeric := round(greatest(coalesce(p_desconto, 0), 0), 2);
  v_lim   numeric;
  v_venda public.vendas;
begin
  select coalesce(sum(round(preco_unitario * quantidade, 2)), 0), coalesce(sum(desconto), 0)
    into v_sub, v_ditem
    from public.venda_itens where venda_id = p_venda_id;

  if v_sub - v_ditem - v_desc < 0 then
    raise exception 'O desconto não pode ser maior que o total.';
  end if;

  if public.papel_atual() = 'balcao' and v_sub > 0 then
    v_lim := coalesce((public.parametro('desconto_max_percentual_balcao'))::numeric, 0);
    if (v_ditem + v_desc) / v_sub * 100 > v_lim + 0.001 then
      raise exception '%', format('Desconto de %s%% acima do limite de %s%% do balcão. Peça a um gerente.',
        round((v_ditem + v_desc) / v_sub * 100, 1), v_lim)
        using hint = 'DESCONTO_ACIMA_LIMITE';
    end if;
  end if;

  update public.vendas
     set subtotal = v_sub, desconto_itens = v_ditem, desconto = v_desc, total = v_sub - v_ditem - v_desc
   where id = p_venda_id
  returning * into v_venda;
  return v_venda;
end;
$$;

revoke all on function public._gravar_itens(bigint, jsonb, bigint) from public, anon, authenticated;
revoke all on function public._totalizar_venda(bigint, numeric) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- RPC: salvar orçamento (criar / alterar). Não movimenta estoque.
--  p_dados: { cliente_id, cliente_nome, cliente_telefone, desconto, observacoes, validade }
--  p_itens: [{ produto_id, quantidade, desconto }]
-- ---------------------------------------------------------------------
create or replace function public.salvar_orcamento(p_id bigint, p_dados jsonb, p_itens jsonb)
returns public.vendas
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id     bigint := p_id;
  v_status text;
  v_val    date;
begin
  perform public.exigir_papel('admin', 'gerente', 'balcao');
  v_val := coalesce(nullif(p_dados ->> 'validade', '')::date,
                    current_date + coalesce((public.parametro('validade_orcamento_dias'))::int, 7));

  if v_id is null then
    insert into public.vendas (tipo, numero, status, cliente_id, cliente_nome, cliente_telefone, observacoes, validade)
    values ('orcamento', nextval('public.orcamentos_numero_seq'), 'aberto',
            nullif(p_dados ->> 'cliente_id', '')::bigint,
            nullif(trim(p_dados ->> 'cliente_nome'), ''),
            nullif(trim(p_dados ->> 'cliente_telefone'), ''),
            nullif(trim(p_dados ->> 'observacoes'), ''),
            v_val)
    returning id into v_id;
  else
    select status into v_status from public.vendas where id = v_id and tipo = 'orcamento' for update;
    if not found then
      raise exception 'Orçamento não encontrado.';
    end if;
    if v_status in ('convertido', 'recusado') then
      raise exception 'Orçamento % não pode mais ser alterado.', case v_status when 'convertido' then 'já convertido em venda' else 'recusado' end;
    end if;
    update public.vendas
       set cliente_id = nullif(p_dados ->> 'cliente_id', '')::bigint,
           cliente_nome = nullif(trim(p_dados ->> 'cliente_nome'), ''),
           cliente_telefone = nullif(trim(p_dados ->> 'cliente_telefone'), ''),
           observacoes = nullif(trim(p_dados ->> 'observacoes'), ''),
           validade = v_val
     where id = v_id;
  end if;

  perform public._gravar_itens(v_id, p_itens, null);
  return public._totalizar_venda(v_id, (p_dados ->> 'desconto')::numeric);
end;
$$;

create or replace function public.atualizar_status_orcamento(p_id bigint, p_status text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_status text;
begin
  perform public.exigir_papel('admin', 'gerente', 'balcao');
  if p_status not in ('aberto', 'enviado', 'aprovado', 'recusado') then
    raise exception 'Situação inválida.';
  end if;
  select status into v_status from public.vendas where id = p_id and tipo = 'orcamento' for update;
  if not found then
    raise exception 'Orçamento não encontrado.';
  end if;
  if v_status = 'convertido' then
    raise exception 'Orçamento já convertido em venda.';
  end if;
  -- "enviado" não rebaixa um orçamento já aprovado
  if p_status = 'enviado' and v_status in ('aprovado', 'recusado') then
    return;
  end if;
  update public.vendas set status = p_status where id = p_id;
end;
$$;

-- ---------------------------------------------------------------------
-- RPC: finalizar venda (normal com cliente ou direta sem cliente)
--  p_dados: { cliente_id, desconto, observacoes, orcamento_id, nota_solicitada }
--  p_pagamentos: [{ forma, valor, parcelas }]  (soma = total; troco não é gravado)
-- ---------------------------------------------------------------------
create or replace function public.finalizar_venda(p_dados jsonb, p_itens jsonb, p_pagamentos jsonb)
returns public.vendas
language plpgsql security definer
set search_path = ''
as $$
declare
  v_cliente  bigint := nullif(p_dados ->> 'cliente_id', '')::bigint;
  v_orc_id   bigint := nullif(p_dados ->> 'orcamento_id', '')::bigint;
  v_orc      public.vendas;
  v_id       bigint;
  v_venda    public.vendas;
  v_pago     numeric;
  v_bloqueia boolean := coalesce((public.parametro('bloquear_estoque_negativo'))::boolean, false);
  r          record;
begin
  perform public.exigir_papel('admin', 'gerente', 'balcao');

  if v_orc_id is not null then
    select * into v_orc from public.vendas where id = v_orc_id and tipo = 'orcamento' for update;
    if not found then
      raise exception 'Orçamento de origem não encontrado.';
    end if;
    if v_orc.status in ('convertido', 'recusado') then
      raise exception 'Este orçamento já foi % e não pode ser convertido.', case v_orc.status when 'convertido' then 'convertido' else 'recusado' end;
    end if;
  end if;

  insert into public.vendas (tipo, numero, status, cliente_id, observacoes, orcamento_id, nota_solicitada, finalizada_em)
  values (case when v_cliente is null then 'direta' else 'venda' end,
          nextval('public.vendas_numero_seq'), 'finalizada', v_cliente,
          nullif(trim(p_dados ->> 'observacoes'), ''), v_orc_id,
          v_cliente is not null and coalesce((p_dados ->> 'nota_solicitada')::boolean, false),
          now())
  returning id into v_id;

  perform public._gravar_itens(v_id, p_itens, v_orc_id);
  v_venda := public._totalizar_venda(v_id, (p_dados ->> 'desconto')::numeric);

  -- Pagamentos
  if p_pagamentos is null or jsonb_typeof(p_pagamentos) <> 'array' or jsonb_array_length(p_pagamentos) = 0 then
    if v_venda.total > 0 then
      raise exception 'Informe a forma de pagamento.';
    end if;
  else
    insert into public.venda_pagamentos (venda_id, forma, valor, parcelas)
    select v_id, x.forma, round(x.valor, 2), coalesce(x.parcelas, 1)
      from jsonb_to_recordset(p_pagamentos) as x(forma text, valor numeric, parcelas smallint)
     where coalesce(x.valor, 0) > 0;
  end if;
  select coalesce(sum(valor), 0) into v_pago from public.venda_pagamentos where venda_id = v_id;
  if abs(v_pago - v_venda.total) > 0.009 then
    raise exception 'Pagamentos (R$ %) diferentes do total da venda (R$ %).', v_pago, v_venda.total;
  end if;

  -- Estoque: confere disponível (descontando reservas da oficina) e dá baixa
  if v_bloqueia then
    for r in
      select i.produto_id, sum(i.quantidade) qtd, p.descricao, p.estoque_atual - p.estoque_reservado disp
        from public.venda_itens i join public.produtos p on p.id = i.produto_id
       where i.venda_id = v_id
       group by i.produto_id, p.descricao, p.estoque_atual, p.estoque_reservado
    loop
      if r.disp < r.qtd then
        raise exception 'Estoque insuficiente para "%": disponível %, na venda %.', r.descricao, r.disp, r.qtd
          using hint = 'ESTOQUE_INSUFICIENTE';
      end if;
    end loop;
  end if;

  for r in select produto_id, quantidade from public.venda_itens where venda_id = v_id order by ordem loop
    perform public._movimentar_estoque(r.produto_id, -r.quantidade, 'venda', null, 'venda', v_id,
                                       'Venda nº ' || v_venda.numero);
  end loop;

  if v_orc_id is not null then
    update public.vendas set status = 'convertido', venda_id = v_id where id = v_orc_id;
  end if;

  select * into v_venda from public.vendas where id = v_id;
  return v_venda;
end;
$$;

-- ---------------------------------------------------------------------
-- RPC: cancelar venda (gerente/admin) com estorno do estoque
-- ---------------------------------------------------------------------
create or replace function public.cancelar_venda(p_id bigint, p_motivo text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_venda public.vendas;
  r       record;
begin
  perform public.exigir_papel('admin', 'gerente');
  if coalesce(trim(p_motivo), '') = '' then
    raise exception 'Informe o motivo do cancelamento.';
  end if;
  select * into v_venda from public.vendas where id = p_id and tipo in ('venda', 'direta') for update;
  if not found then
    raise exception 'Venda não encontrada.';
  end if;
  if v_venda.status <> 'finalizada' then
    raise exception 'Esta venda já está cancelada.';
  end if;

  update public.vendas
     set status = 'cancelada', cancelada_em = now(), cancelado_por = auth.uid(), motivo_cancelamento = trim(p_motivo)
   where id = p_id;

  for r in select produto_id, quantidade from public.venda_itens where venda_id = p_id order by ordem loop
    perform public._movimentar_estoque(r.produto_id, r.quantidade, 'estorno_venda', null, 'venda', p_id,
                                       'Cancelamento da venda nº ' || v_venda.numero || ': ' || trim(p_motivo));
  end loop;

  -- o orçamento de origem volta a ficar aprovado (pode ser convertido de novo)
  if v_venda.orcamento_id is not null then
    update public.vendas set status = 'aprovado', venda_id = null where id = v_venda.orcamento_id;
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- Orçamento público (link enviado ao cliente pelo WhatsApp). Acesso só por token.
-- ---------------------------------------------------------------------
create or replace function public.orcamento_publico(p_token uuid)
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'loja', (select jsonb_build_object(
               'nome_fantasia', c.nome_fantasia, 'razao_social', c.razao_social, 'cnpj', c.cnpj,
               'endereco', c.endereco, 'numero', c.numero, 'bairro', c.bairro, 'cidade', c.cidade, 'uf', c.uf,
               'cep', c.cep, 'telefone', c.telefone, 'whatsapp', c.whatsapp, 'email', c.email)
             from public.configuracoes c where c.id = 1),
    'orcamento', jsonb_build_object(
      'numero', v.numero, 'status', v.status, 'data', v.created_at, 'validade', v.validade,
      'subtotal', v.subtotal, 'desconto_itens', v.desconto_itens, 'desconto', v.desconto, 'total', v.total,
      'observacoes', v.observacoes,
      'cliente', coalesce(cl.nome, v.cliente_nome),
      'cliente_telefone', coalesce(cl.celular, cl.telefone, v.cliente_telefone),
      'cliente_documento', cl.cpf_cnpj),
    'itens', coalesce((select jsonb_agg(jsonb_build_object(
               'descricao', i.descricao, 'numero_fabricante', i.numero_fabricante, 'unidade', i.unidade,
               'quantidade', i.quantidade, 'preco_unitario', i.preco_unitario, 'desconto', i.desconto, 'total', i.total)
               order by i.ordem)
             from public.venda_itens i where i.venda_id = v.id), '[]'::jsonb)
  )
  from public.vendas v
  left join public.clientes cl on cl.id = v.cliente_id
  where v.token_publico = p_token and v.tipo = 'orcamento'
$$;

-- Permissões das funções
revoke execute on function public.tg_cliente_normaliza() from public, anon, authenticated;
grant execute on function public.pesquisar_clientes(text, int) to authenticated;
grant execute on function public.salvar_orcamento(bigint, jsonb, jsonb) to authenticated;
grant execute on function public.atualizar_status_orcamento(bigint, text) to authenticated;
grant execute on function public.finalizar_venda(jsonb, jsonb, jsonb) to authenticated;
grant execute on function public.cancelar_venda(bigint, text) to authenticated;
grant execute on function public.orcamento_publico(uuid) to anon, authenticated;
