-- =====================================================================
-- Fase 5: Notas de entrada (NF-e de compra) com conciliação anti-duplicação
--  - Fornecedores e o vínculo "código do fornecedor -> produto da loja"
--  - Nota importada por XML ou baixada da SEFAZ (via provedor fiscal)
--  - Conferência item a item antes de dar entrada no estoque
-- =====================================================================

-- Novo tipo de movimento: estorno de uma entrada de nota
alter table public.movimentos_estoque drop constraint movimentos_estoque_tipo_check;
alter table public.movimentos_estoque add constraint movimentos_estoque_tipo_check check (tipo in (
  'cadastro_inicial', 'ajuste', 'inventario',
  'entrada_nota', 'estorno_nota', 'venda', 'estorno_venda',
  'os', 'estorno_os', 'devolucao'));

-- Margem padrão para sugerir o preço de venda de produtos novos (%)
update public.configuracoes
   set parametros = jsonb_build_object('markup_padrao', 100) || parametros
 where id = 1;

-- ---------------------------------------------------------------------
-- Fornecedores
-- ---------------------------------------------------------------------
create table public.fornecedores (
  id                 bigint generated always as identity primary key,
  cnpj               text unique,            -- só dígitos (CNPJ ou CPF)
  razao_social       text not null check (length(trim(razao_social)) > 0),
  nome_fantasia      text,
  inscricao_estadual text,
  endereco           text,
  numero             text,
  bairro             text,
  cidade             text,
  uf                 text,
  cep                text,
  telefone           text,
  email              text,
  ativo              boolean not null default true,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create trigger fornecedores_updated_at before update on public.fornecedores
  for each row execute function public.tg_set_updated_at();

-- Memória de vínculos: o código que o fornecedor usa -> produto da loja
create table public.produto_fornecedor (
  id                   bigint generated always as identity primary key,
  fornecedor_id        bigint not null references public.fornecedores (id) on delete cascade,
  codigo_fornecedor    text not null,
  produto_id           bigint not null references public.produtos (id) on delete cascade,
  descricao_fornecedor text,
  ean                  text,
  unidade_fornecedor   text,
  fator_conversao      numeric(12, 4) not null default 1 check (fator_conversao > 0),
  ultimo_custo         numeric(12, 4),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (fornecedor_id, codigo_fornecedor)
);
create index produto_fornecedor_produto_idx on public.produto_fornecedor (produto_id);
create trigger produto_fornecedor_updated_at before update on public.produto_fornecedor
  for each row execute function public.tg_set_updated_at();

-- ---------------------------------------------------------------------
-- Notas de entrada
-- ---------------------------------------------------------------------
create table public.notas_entrada (
  id                bigint generated always as identity primary key,
  chave             text not null unique check (chave ~ '^\d{44}$'),
  numero            bigint,
  serie             int,
  emissao           timestamptz,
  natureza_operacao text,
  fornecedor_id     bigint references public.fornecedores (id),
  emitente_cnpj     text,
  emitente_nome     text,
  destinatario_cnpj text,
  valor_produtos    numeric(14, 2) not null default 0,
  valor_frete       numeric(14, 2) not null default 0,
  valor_seguro      numeric(14, 2) not null default 0,
  valor_desconto    numeric(14, 2) not null default 0,
  valor_outros      numeric(14, 2) not null default 0,
  valor_ipi         numeric(14, 2) not null default 0,
  valor_icms_st     numeric(14, 2) not null default 0,
  valor_total       numeric(14, 2) not null default 0,
  -- resumo: só o resumo veio da SEFAZ (falta baixar o XML)
  -- pendente: XML lido, aguardando conferência; importada: entrou no estoque
  status            text not null default 'pendente' check (status in ('resumo', 'pendente', 'importada', 'ignorada')),
  origem            text not null default 'xml' check (origem in ('xml', 'sefaz')),
  situacao_sefaz    text,     -- autorizada / cancelada / denegada (busca automática)
  manifestacao      text,     -- ciencia / confirmacao / desconhecimento / nao_realizada
  xml               text,
  observacoes       text,
  importada_em      timestamptz,
  importada_por     uuid references auth.users (id),
  created_by        uuid default auth.uid() references auth.users (id),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index notas_entrada_status_idx on public.notas_entrada (status, emissao desc);
create index notas_entrada_fornecedor_idx on public.notas_entrada (fornecedor_id);
create trigger notas_entrada_updated_at before update on public.notas_entrada
  for each row execute function public.tg_set_updated_at();

create table public.nota_entrada_itens (
  id                bigint generated always as identity primary key,
  nota_id           bigint not null references public.notas_entrada (id) on delete cascade,
  n_item            int not null,
  codigo_fornecedor text not null,
  ean               text,
  descricao         text not null,
  ncm               text,
  cest              text,
  cfop              text,
  unidade           text,
  quantidade        numeric(14, 4) not null check (quantidade > 0),
  valor_unitario    numeric(18, 8) not null default 0,
  valor_total       numeric(14, 2) not null default 0,
  valor_desconto    numeric(14, 2) not null default 0,
  valor_frete       numeric(14, 2) not null default 0,
  valor_seguro      numeric(14, 2) not null default 0,
  valor_outros      numeric(14, 2) not null default 0,
  valor_ipi         numeric(14, 2) not null default 0,
  valor_icms_st     numeric(14, 2) not null default 0,
  -- custo efetivo do item: produtos - desconto + frete + seguro + outros + IPI + ST
  custo_total       numeric(14, 2) generated always as
                      (valor_total - valor_desconto + valor_frete + valor_seguro + valor_outros + valor_ipi + valor_icms_st) stored,
  origem            smallint,
  -- Conciliação
  produto_id        bigint references public.produtos (id) on delete set null,
  fator_conversao   numeric(12, 4) not null default 1 check (fator_conversao > 0),
  acao              text check (acao in ('vincular', 'novo', 'ignorar')),
  sugestao          text check (sugestao in ('fornecedor', 'codigo_barras', 'numero_fabricante')),
  unique (nota_id, n_item)
);
create index nota_entrada_itens_produto_idx on public.nota_entrada_itens (produto_id);

-- Estado das buscas automáticas (ex.: última versão/NSU consultada)
create table public.sincronizacoes (
  chave         text primary key,
  valor         text,
  atualizado_em timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Acesso: leitura para usuários ativos; gravação só pelas funções
-- ---------------------------------------------------------------------
alter table public.fornecedores enable row level security;
alter table public.produto_fornecedor enable row level security;
alter table public.notas_entrada enable row level security;
alter table public.nota_entrada_itens enable row level security;
alter table public.sincronizacoes enable row level security;
create policy fornecedores_select on public.fornecedores for select to authenticated using (public.usuario_ativo());
create policy fornecedores_update on public.fornecedores for update to authenticated using (public.tem_papel('admin', 'gerente'));
create policy produto_fornecedor_select on public.produto_fornecedor for select to authenticated using (public.usuario_ativo());
create policy produto_fornecedor_delete on public.produto_fornecedor for delete to authenticated using (public.tem_papel('admin', 'gerente'));
create policy notas_entrada_select on public.notas_entrada for select to authenticated using (public.tem_papel('admin', 'gerente', 'balcao'));
create policy nota_entrada_itens_select on public.nota_entrada_itens for select to authenticated using (public.tem_papel('admin', 'gerente', 'balcao'));
create policy sincronizacoes_select on public.sincronizacoes for select to authenticated using (public.usuario_ativo());
revoke insert, update, delete on public.fornecedores, public.produto_fornecedor, public.notas_entrada,
  public.nota_entrada_itens, public.sincronizacoes from anon, authenticated;
grant update on public.fornecedores to authenticated;
grant delete on public.produto_fornecedor to authenticated;
revoke all on public.fornecedores, public.produto_fornecedor, public.notas_entrada,
  public.nota_entrada_itens, public.sincronizacoes from anon;

-- ---------------------------------------------------------------------
-- Funções
-- ---------------------------------------------------------------------

-- GTIN/EAN válido (8, 12, 13 ou 14 dígitos com dígito verificador)
create or replace function public.f_gtin_valido(p text)
returns boolean
language plpgsql immutable
set search_path = ''
as $$
declare
  s text := coalesce(trim(p), '');
  soma int := 0;
  i int;
  n int;
begin
  if s !~ '^\d+$' or length(s) not in (8, 12, 13, 14) or s ~ '^0+$' then
    return false;
  end if;
  n := length(s);
  for i in 1 .. n - 1 loop
    soma := soma + substr(s, n - i, 1)::int * case when i % 2 = 1 then 3 else 1 end;
  end loop;
  return (10 - soma % 10) % 10 = substr(s, n, 1)::int;
end;
$$;

-- Produto que já usa um código de barras (principal ou adicional)
create or replace function public._produto_do_codigo(p_codigo text)
returns bigint
language sql stable
set search_path = ''
as $$
  select coalesce(
    (select id from public.produtos where codigo_barras = trim(p_codigo)),
    (select produto_id from public.produto_codigos_barras where codigo = trim(p_codigo)))
$$;

-- Produtos com descrição parecida (para conferir itens sem vínculo)
create or replace function public.produtos_parecidos(p_texto text, p_limite int default 5)
returns table (id bigint, descricao text, codigo_barras text, numero_fabricante text, marca text,
               estoque_atual numeric, preco_venda numeric, similaridade real)
language sql stable
set search_path = ''
as $$
  select p.id, p.descricao, p.codigo_barras, p.numero_fabricante, m.nome, p.estoque_atual, p.preco_venda,
         extensions.similarity(p.descricao_norm, public.f_normaliza(p_texto)) as sim
    from public.produtos p
    left join public.marcas m on m.id = p.marca_id
   where p.ativo
     and extensions.similarity(p.descricao_norm, public.f_normaliza(p_texto)) >= 0.2
   order by sim desc
   limit greatest(1, least(coalesce(p_limite, 5), 20))
$$;

-- Sugere o produto da loja para cada item ainda sem decisão
create or replace function public._sugerir_vinculos(p_nota_id bigint)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_forn bigint;
  r record;
  v_prod bigint;
  v_fator numeric;
  v_sug text;
begin
  select fornecedor_id into v_forn from public.notas_entrada where id = p_nota_id;
  for r in select * from public.nota_entrada_itens where nota_id = p_nota_id and acao is null loop
    v_prod := null; v_fator := 1; v_sug := null;
    -- 1) já comprado deste fornecedor com este código
    select pf.produto_id, pf.fator_conversao into v_prod, v_fator
      from public.produto_fornecedor pf
      join public.produtos p on p.id = pf.produto_id
     where pf.fornecedor_id = v_forn and pf.codigo_fornecedor = r.codigo_fornecedor;
    if v_prod is not null then
      v_sug := 'fornecedor';
    end if;
    -- 2) mesmo código de barras
    if v_prod is null and public.f_gtin_valido(r.ean) then
      v_prod := public._produto_do_codigo(r.ean);
      v_fator := 1;
      if v_prod is not null then v_sug := 'codigo_barras'; end if;
    end if;
    -- 3) código do fornecedor igual ao nº do fabricante/original de um único produto
    if v_prod is null and length(public.f_normaliza_codigo(r.codigo_fornecedor)) >= 4 then
      select min(p.id) into v_prod
        from public.produtos p
       where p.fabricante_norm = public.f_normaliza_codigo(r.codigo_fornecedor)
          or p.original_norm = public.f_normaliza_codigo(r.codigo_fornecedor)
      having count(*) = 1;
      v_fator := 1;
      if v_prod is not null then v_sug := 'numero_fabricante'; end if;
    end if;
    if v_prod is not null then
      update public.nota_entrada_itens
         set produto_id = v_prod, fator_conversao = coalesce(v_fator, 1), acao = 'vincular', sugestao = v_sug
       where id = r.id;
    end if;
  end loop;
end;
$$;

-- ---------------------------------------------------------------------
-- RPC: registra a nota lida do XML (não mexe no estoque)
--  p_nota: chave, numero, serie, emissao, natureza_operacao, destinatario_cnpj, origem,
--          emitente{cnpj, razao_social, nome_fantasia, inscricao_estadual, endereco, numero,
--                   bairro, cidade, uf, cep, telefone},
--          totais{produtos, frete, seguro, desconto, outros, ipi, icms_st, total}, xml
--  p_itens: [{n_item, codigo, ean, descricao, ncm, cest, cfop, unidade, quantidade,
--             valor_unitario, valor_total, desconto, frete, seguro, outros, ipi, icms_st, origem}]
-- ---------------------------------------------------------------------
create or replace function public.registrar_nota_entrada(p_nota jsonb, p_itens jsonb)
returns bigint
language plpgsql security definer
set search_path = ''
as $$
declare
  v_chave text := regexp_replace(coalesce(p_nota->>'chave', ''), '\D', '', 'g');
  v_existente public.notas_entrada;
  v_emit jsonb := coalesce(p_nota->'emitente', '{}'::jsonb);
  v_tot jsonb := coalesce(p_nota->'totais', '{}'::jsonb);
  v_cnpj text := nullif(regexp_replace(coalesce(v_emit->>'cnpj', ''), '\D', '', 'g'), '');
  v_forn bigint;
  v_id bigint;
begin
  perform public.exigir_papel('admin', 'gerente', 'balcao');
  if length(v_chave) <> 44 then
    raise exception 'Chave de acesso inválida: o XML não parece ser de uma NF-e.';
  end if;
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
    raise exception 'A nota não tem itens.';
  end if;

  select * into v_existente from public.notas_entrada where chave = v_chave for update;
  if found and v_existente.status = 'importada' then
    raise exception 'Esta nota (nº %) já foi importada em %.', v_existente.numero,
      to_char(v_existente.importada_em at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI');
  end if;

  -- Fornecedor (cria ou atualiza pelo CNPJ)
  if v_cnpj is not null then
    insert into public.fornecedores (cnpj, razao_social, nome_fantasia, inscricao_estadual, endereco, numero,
                                     bairro, cidade, uf, cep, telefone)
    values (v_cnpj, coalesce(nullif(trim(v_emit->>'razao_social'), ''), 'Fornecedor ' || v_cnpj),
            nullif(trim(v_emit->>'nome_fantasia'), ''), nullif(trim(v_emit->>'inscricao_estadual'), ''),
            nullif(trim(v_emit->>'endereco'), ''), nullif(trim(v_emit->>'numero'), ''), nullif(trim(v_emit->>'bairro'), ''),
            nullif(trim(v_emit->>'cidade'), ''), nullif(trim(v_emit->>'uf'), ''), nullif(trim(v_emit->>'cep'), ''),
            nullif(trim(v_emit->>'telefone'), ''))
    on conflict (cnpj) do update
       set razao_social = excluded.razao_social,
           nome_fantasia = coalesce(excluded.nome_fantasia, public.fornecedores.nome_fantasia),
           inscricao_estadual = coalesce(excluded.inscricao_estadual, public.fornecedores.inscricao_estadual),
           endereco = coalesce(excluded.endereco, public.fornecedores.endereco),
           numero = coalesce(excluded.numero, public.fornecedores.numero),
           bairro = coalesce(excluded.bairro, public.fornecedores.bairro),
           cidade = coalesce(excluded.cidade, public.fornecedores.cidade),
           uf = coalesce(excluded.uf, public.fornecedores.uf),
           cep = coalesce(excluded.cep, public.fornecedores.cep),
           telefone = coalesce(excluded.telefone, public.fornecedores.telefone)
    returning id into v_forn;
  end if;

  if v_existente.id is null then
    insert into public.notas_entrada (chave, origem) values (v_chave, coalesce(nullif(p_nota->>'origem', ''), 'xml'))
    returning id into v_id;
  else
    v_id := v_existente.id;
    delete from public.nota_entrada_itens where nota_id = v_id;
  end if;

  update public.notas_entrada
     set numero = nullif(p_nota->>'numero', '')::bigint,
         serie = nullif(p_nota->>'serie', '')::int,
         emissao = nullif(p_nota->>'emissao', '')::timestamptz,
         natureza_operacao = nullif(p_nota->>'natureza_operacao', ''),
         fornecedor_id = v_forn,
         emitente_cnpj = v_cnpj,
         emitente_nome = coalesce(nullif(trim(v_emit->>'razao_social'), ''), emitente_nome),
         destinatario_cnpj = nullif(regexp_replace(coalesce(p_nota->>'destinatario_cnpj', ''), '\D', '', 'g'), ''),
         valor_produtos = coalesce((v_tot->>'produtos')::numeric, 0),
         valor_frete = coalesce((v_tot->>'frete')::numeric, 0),
         valor_seguro = coalesce((v_tot->>'seguro')::numeric, 0),
         valor_desconto = coalesce((v_tot->>'desconto')::numeric, 0),
         valor_outros = coalesce((v_tot->>'outros')::numeric, 0),
         valor_ipi = coalesce((v_tot->>'ipi')::numeric, 0),
         valor_icms_st = coalesce((v_tot->>'icms_st')::numeric, 0),
         valor_total = coalesce((v_tot->>'total')::numeric, 0),
         xml = nullif(p_nota->>'xml', ''),
         manifestacao = coalesce(nullif(p_nota->>'manifestacao', ''), manifestacao),
         status = case when status = 'ignorada' then 'ignorada' else 'pendente' end
   where id = v_id;

  insert into public.nota_entrada_itens
    (nota_id, n_item, codigo_fornecedor, ean, descricao, ncm, cest, cfop, unidade, quantidade, valor_unitario, valor_total,
     valor_desconto, valor_frete, valor_seguro, valor_outros, valor_ipi, valor_icms_st, origem)
  select v_id, x.n_item, coalesce(nullif(trim(x.codigo), ''), x.n_item::text),
         case when public.f_gtin_valido(x.ean) then trim(x.ean) end,
         trim(x.descricao), nullif(trim(x.ncm), ''), nullif(trim(x.cest), ''), nullif(trim(x.cfop), ''),
         nullif(upper(trim(x.unidade)), ''), x.quantidade, coalesce(x.valor_unitario, 0), coalesce(x.valor_total, 0),
         coalesce(x.desconto, 0), coalesce(x.frete, 0), coalesce(x.seguro, 0), coalesce(x.outros, 0),
         coalesce(x.ipi, 0), coalesce(x.icms_st, 0), x.origem
    from jsonb_to_recordset(p_itens) as x(n_item int, codigo text, ean text, descricao text, ncm text, cest text, cfop text,
         unidade text, quantidade numeric, valor_unitario numeric, valor_total numeric, desconto numeric, frete numeric,
         seguro numeric, outros numeric, ipi numeric, icms_st numeric, origem smallint);

  perform public._sugerir_vinculos(v_id);
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------
-- RPC: resumos de NF-e encontrados na busca automática (SEFAZ via provedor)
--  p_notas: [{chave, emitente_cnpj, emitente_nome, emissao, valor_total, situacao, manifestacao}]
-- ---------------------------------------------------------------------
create or replace function public.registrar_resumos_nfe(p_notas jsonb)
returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_novas int := 0;
  v_inserida boolean;
  r record;
begin
  perform public.exigir_papel('admin', 'gerente', 'balcao');
  for r in select * from jsonb_to_recordset(coalesce(p_notas, '[]'::jsonb))
             as x(chave text, emitente_cnpj text, emitente_nome text, emissao timestamptz, valor_total numeric,
                  situacao text, manifestacao text, numero bigint, serie int)
  loop
    continue when coalesce(r.chave, '') !~ '^\d{44}$';
    insert into public.notas_entrada (chave, status, origem, emitente_cnpj, emitente_nome, emissao, valor_total,
                                      situacao_sefaz, manifestacao, numero, serie)
    values (r.chave, 'resumo', 'sefaz', regexp_replace(coalesce(r.emitente_cnpj, ''), '\D', '', 'g'), r.emitente_nome,
            r.emissao, coalesce(r.valor_total, 0), r.situacao, r.manifestacao,
            coalesce(r.numero, substr(r.chave, 26, 9)::bigint), coalesce(r.serie, substr(r.chave, 23, 3)::int))
    on conflict (chave) do update
       set situacao_sefaz = coalesce(excluded.situacao_sefaz, public.notas_entrada.situacao_sefaz),
           manifestacao = coalesce(excluded.manifestacao, public.notas_entrada.manifestacao)
    returning (xmax = 0) into v_inserida;
    if v_inserida then
      v_novas := v_novas + 1;
    end if;
  end loop;
  return v_novas;
end;
$$;

create or replace function public.salvar_sincronizacao(p_chave text, p_valor text)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.exigir_papel('admin', 'gerente', 'balcao');
  insert into public.sincronizacoes (chave, valor) values (p_chave, p_valor)
  on conflict (chave) do update set valor = excluded.valor, atualizado_em = now();
end;
$$;

-- ---------------------------------------------------------------------
-- RPC: confirma a conferência e dá entrada no estoque
--  p_itens: [{id, acao: vincular|novo|ignorar, produto_id, fator, preco_venda,
--             novo: {descricao, codigo_barras, numero_fabricante, numero_original, grupo_id, marca_id,
--                    aplicacao, localizacao, unidade, preco_venda}}]
-- ---------------------------------------------------------------------
create or replace function public.importar_nota_entrada(p_id bigint, p_itens jsonb)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_nota public.notas_entrada;
  v_item public.nota_entrada_itens;
  d jsonb;
  v_acao text;
  v_prod bigint;
  v_fator numeric;
  v_qtd numeric;
  v_custo numeric;
  v_novo jsonb;
  v_cod text;
  v_preco numeric;
  v_entradas int := 0;
  v_novos int := 0;
  v_ignorados int := 0;
  v_produtos bigint[] := '{}';
  v_obs text;
begin
  perform public.exigir_papel('admin', 'gerente', 'balcao');
  select * into v_nota from public.notas_entrada where id = p_id for update;
  if not found then
    raise exception 'Nota de entrada não encontrada.';
  end if;
  if v_nota.status = 'importada' then
    raise exception 'Esta nota já foi importada.';
  end if;
  if v_nota.status <> 'pendente' then
    raise exception 'Baixe o XML da nota antes de importar.';
  end if;
  v_obs := format('NF-e %s - %s', v_nota.numero, coalesce(v_nota.emitente_nome, v_nota.emitente_cnpj, ''));

  for v_item in select * from public.nota_entrada_itens where nota_id = p_id order by n_item loop
    select x into d from jsonb_array_elements(coalesce(p_itens, '[]'::jsonb)) x
     where (x->>'id')::bigint = v_item.id;
    v_acao := coalesce(d->>'acao', v_item.acao);
    if v_acao is null then
      raise exception 'Item % (%): escolha vincular a um produto, cadastrar como novo ou ignorar.', v_item.n_item, v_item.descricao;
    end if;
    if v_acao not in ('vincular', 'novo', 'ignorar') then
      raise exception 'Ação inválida no item %.', v_item.n_item;
    end if;

    if v_acao = 'ignorar' then
      update public.nota_entrada_itens set acao = 'ignorar', produto_id = null where id = v_item.id;
      v_ignorados := v_ignorados + 1;
      continue;
    end if;

    v_fator := coalesce(nullif(d->>'fator', '')::numeric, v_item.fator_conversao, 1);
    if v_fator <= 0 then
      raise exception 'Fator de conversão inválido no item %.', v_item.n_item;
    end if;
    v_qtd := round(v_item.quantidade * v_fator, 3);
    v_custo := round(v_item.custo_total / v_qtd, 4);
    v_preco := nullif(d->>'preco_venda', '')::numeric;

    if v_acao = 'vincular' then
      v_prod := coalesce(nullif(d->>'produto_id', '')::bigint, v_item.produto_id);
      if v_prod is null or not exists (select 1 from public.produtos where id = v_prod) then
        raise exception 'Item % (%): selecione o produto da loja para vincular.', v_item.n_item, v_item.descricao;
      end if;
    else
      -- Produto inédito: cadastro explícito pelo usuário
      v_novo := coalesce(d->'novo', '{}'::jsonb);
      v_cod := nullif(trim(coalesce(v_novo->>'codigo_barras', v_item.ean, '')), '');
      if v_cod is not null and public._produto_do_codigo(v_cod) is not null then
        if v_novo->>'codigo_barras' is not null then
          raise exception 'Item %: o código de barras % já pertence a outro produto. Vincule a ele em vez de cadastrar.', v_item.n_item, v_cod;
        end if;
        v_cod := null;   -- EAN da nota já usado: gera código interno
      end if;
      insert into public.produtos (descricao, codigo_barras, numero_fabricante, numero_original, grupo_id, marca_id,
                                   aplicacao, localizacao, unidade, preco_venda, preco_custo, ncm, cest, origem)
      values (coalesce(nullif(trim(v_novo->>'descricao'), ''), v_item.descricao), v_cod,
              coalesce(nullif(trim(v_novo->>'numero_fabricante'), ''), v_item.codigo_fornecedor),
              nullif(trim(v_novo->>'numero_original'), ''),
              nullif(v_novo->>'grupo_id', '')::bigint, nullif(v_novo->>'marca_id', '')::bigint,
              nullif(trim(v_novo->>'aplicacao'), ''), nullif(trim(v_novo->>'localizacao'), ''),
              coalesce(nullif(upper(trim(v_novo->>'unidade')), ''), case when v_fator = 1 then v_item.unidade end, 'UN'),
              coalesce(nullif(v_novo->>'preco_venda', '')::numeric, v_preco, 0), v_custo,
              v_item.ncm, v_item.cest, coalesce(v_item.origem, 0))
      returning id into v_prod;
      v_novos := v_novos + 1;
      v_preco := null;
    end if;

    perform public._movimentar_estoque(v_prod, v_qtd, 'entrada_nota', v_custo, 'nota_entrada', p_id, v_obs);
    v_entradas := v_entradas + 1;
    v_produtos := v_produtos || v_prod;

    -- Atualiza preço de venda, se informado, e completa dados fiscais em branco
    update public.produtos
       set preco_venda = coalesce(v_preco, preco_venda),
           ncm = coalesce(ncm, v_item.ncm),
           cest = coalesce(cest, v_item.cest)
     where id = v_prod;

    -- Memoriza o código de barras do fornecedor no produto (anti-duplicação)
    if v_item.ean is not null and public._produto_do_codigo(v_item.ean) is null then
      insert into public.produto_codigos_barras (codigo, produto_id) values (v_item.ean, v_prod);
    end if;

    -- Memoriza o vínculo código do fornecedor -> produto
    if v_nota.fornecedor_id is not null then
      insert into public.produto_fornecedor (fornecedor_id, codigo_fornecedor, produto_id, descricao_fornecedor, ean,
                                             unidade_fornecedor, fator_conversao, ultimo_custo)
      values (v_nota.fornecedor_id, v_item.codigo_fornecedor, v_prod, v_item.descricao, v_item.ean, v_item.unidade, v_fator, v_custo)
      on conflict (fornecedor_id, codigo_fornecedor) do update
         set produto_id = excluded.produto_id, descricao_fornecedor = excluded.descricao_fornecedor,
             ean = coalesce(excluded.ean, public.produto_fornecedor.ean), unidade_fornecedor = excluded.unidade_fornecedor,
             fator_conversao = excluded.fator_conversao, ultimo_custo = excluded.ultimo_custo;
    end if;

    update public.nota_entrada_itens
       set acao = v_acao, produto_id = v_prod, fator_conversao = v_fator
     where id = v_item.id;
  end loop;

  if v_entradas = 0 then
    raise exception 'Nenhum item para dar entrada: todos foram ignorados. Use "Ignorar nota" se ela não for de mercadoria para revenda.';
  end if;

  update public.notas_entrada
     set status = 'importada', importada_em = now(), importada_por = auth.uid()
   where id = p_id;

  return jsonb_build_object('entradas', v_entradas, 'novos', v_novos, 'ignorados', v_ignorados, 'produtos', to_jsonb(v_produtos));
end;
$$;

-- ---------------------------------------------------------------------
-- RPC: estorna a entrada (conferência errada) e devolve a nota para conferência
-- ---------------------------------------------------------------------
create or replace function public.estornar_nota_entrada(p_id bigint, p_motivo text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_nota public.notas_entrada;
  r record;
begin
  perform public.exigir_papel('admin', 'gerente');
  if coalesce(trim(p_motivo), '') = '' then
    raise exception 'Informe o motivo do estorno.';
  end if;
  select * into v_nota from public.notas_entrada where id = p_id for update;
  if not found or v_nota.status <> 'importada' then
    raise exception 'Só é possível estornar uma nota já importada.';
  end if;
  for r in select produto_id, sum(quantidade) q
             from public.movimentos_estoque
            where origem_tipo = 'nota_entrada' and origem_id = p_id
            group by produto_id
           having sum(quantidade) <> 0
  loop
    perform public._movimentar_estoque(r.produto_id, -r.q, 'estorno_nota', null, 'nota_entrada', p_id,
                                       format('Estorno NF-e %s: %s', v_nota.numero, trim(p_motivo)));
  end loop;
  update public.notas_entrada
     set status = 'pendente', importada_em = null, importada_por = null,
         observacoes = concat_ws(E'\n', observacoes, format('Estornada em %s: %s',
           to_char(now() at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI'), trim(p_motivo)))
   where id = p_id;
end;
$$;

-- RPC: ignorar (nota que não é de mercadoria para revenda) ou voltar para pendente
create or replace function public.ignorar_nota_entrada(p_id bigint, p_ignorar boolean)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_status text;
begin
  perform public.exigir_papel('admin', 'gerente', 'balcao');
  select status into v_status from public.notas_entrada where id = p_id for update;
  if not found then
    raise exception 'Nota de entrada não encontrada.';
  end if;
  if v_status = 'importada' then
    raise exception 'A nota já foi importada; para desfazer, estorne a entrada.';
  end if;
  update public.notas_entrada
     set status = case when p_ignorar then 'ignorada'
                       when xml is null and not exists (select 1 from public.nota_entrada_itens where nota_id = p_id) then 'resumo'
                       else 'pendente' end
   where id = p_id;
end;
$$;

-- Permissões das funções
revoke execute on function public.f_gtin_valido(text) from public, anon;
revoke execute on function public._produto_do_codigo(text) from public, anon, authenticated;
revoke execute on function public._sugerir_vinculos(bigint) from public, anon, authenticated;
revoke execute on function public.produtos_parecidos(text, int) from public, anon;
revoke execute on function public.registrar_nota_entrada(jsonb, jsonb) from public, anon;
revoke execute on function public.registrar_resumos_nfe(jsonb) from public, anon;
revoke execute on function public.salvar_sincronizacao(text, text) from public, anon;
revoke execute on function public.importar_nota_entrada(bigint, jsonb) from public, anon;
revoke execute on function public.estornar_nota_entrada(bigint, text) from public, anon;
revoke execute on function public.ignorar_nota_entrada(bigint, boolean) from public, anon;
grant execute on function public.f_gtin_valido(text) to authenticated;
grant execute on function public.produtos_parecidos(text, int) to authenticated;
grant execute on function public.registrar_nota_entrada(jsonb, jsonb) to authenticated;
grant execute on function public.registrar_resumos_nfe(jsonb) to authenticated;
grant execute on function public.salvar_sincronizacao(text, text) to authenticated;
grant execute on function public.importar_nota_entrada(bigint, jsonb) to authenticated;
grant execute on function public.estornar_nota_entrada(bigint, text) to authenticated;
grant execute on function public.ignorar_nota_entrada(bigint, boolean) to authenticated;
