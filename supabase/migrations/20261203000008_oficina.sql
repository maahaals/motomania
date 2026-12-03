-- =====================================================================
-- Motomania ERP - Fase 4: Ordem de Serviço (oficina)
--  * técnicos (com % de comissão configurável pelo dono)
--  * serviços padrão (por hora ou por serviço)
--  * veículos do cliente
--  * O.S. com mão de obra, peças, laudo, resumo financeiro e histórico
--  * Peças RESERVADAS enquanto aguarda autorização; BAIXADAS na aprovação
-- =====================================================================

-- ---------------------------------------------------------------------
-- Técnicos / mecânicos
-- ---------------------------------------------------------------------
create table public.tecnicos (
  id                   bigint generated always as identity primary key,
  nome                 text not null check (length(trim(nome)) > 0),
  perfil_id            uuid references public.perfis (id) on delete set null,  -- login do mecânico (opcional)
  telefone             text,
  comissao_servico_pct numeric(5, 2) not null default 0 check (comissao_servico_pct between 0 and 100),
  comissao_peca_pct    numeric(5, 2) not null default 0 check (comissao_peca_pct between 0 and 100),
  ativo                boolean not null default true,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
create unique index tecnicos_perfil_uk on public.tecnicos (perfil_id) where perfil_id is not null;
create trigger tecnicos_updated_at before update on public.tecnicos
  for each row execute function public.tg_set_updated_at();

-- ---------------------------------------------------------------------
-- Serviços padrão (ex.: Alinhamento de chassi)
-- ---------------------------------------------------------------------
create table public.servicos (
  id              bigint generated always as identity primary key,
  descricao       text not null check (length(trim(descricao)) > 0),
  cobranca        text not null default 'servico' check (cobranca in ('hora', 'servico')),
  valor           numeric(12, 2) not null default 0 check (valor >= 0),   -- valor do serviço ou da hora
  tempo_estimado  numeric(6, 2),                                           -- horas (informativo)
  codigo_lc116    text,                                                    -- item da lista de serviços (NFS-e)
  ativo           boolean not null default true,
  descricao_norm  text generated always as (public.f_normaliza(descricao)) stored,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index servicos_descricao_trgm on public.servicos using gin (descricao_norm extensions.gin_trgm_ops);
create trigger servicos_updated_at before update on public.servicos
  for each row execute function public.tg_set_updated_at();

-- ---------------------------------------------------------------------
-- Veículos (motos) do cliente
-- ---------------------------------------------------------------------
create table public.veiculos (
  id          bigint generated always as identity primary key,
  cliente_id  bigint not null references public.clientes (id),
  modelo      text not null check (length(trim(modelo)) > 0),
  ano         text,
  marca       text,
  placa       text,     -- maiúsculas, sem traço
  chassi      text,
  cor         text,
  km          integer check (km >= 0),
  observacoes text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index veiculos_cliente_idx on public.veiculos (cliente_id);
create index veiculos_placa_idx on public.veiculos (placa);

create or replace function public.f_normaliza_placa(p text)
returns text
language sql immutable
set search_path = ''
as $$
  select nullif(upper(regexp_replace(coalesce(p, ''), '[^A-Za-z0-9]', '', 'g')), '')
$$;

create or replace function public.tg_veiculo_normaliza()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.placa := public.f_normaliza_placa(new.placa);
  new.chassi := nullif(upper(trim(coalesce(new.chassi, ''))), '');
  new.modelo := trim(new.modelo);
  return new;
end;
$$;
create trigger veiculos_normaliza before insert or update on public.veiculos
  for each row execute function public.tg_veiculo_normaliza();
create trigger veiculos_updated_at before update on public.veiculos
  for each row execute function public.tg_set_updated_at();

-- ---------------------------------------------------------------------
-- Ordens de serviço
-- ---------------------------------------------------------------------
create sequence public.os_numero_seq start 1;

create table public.ordens_servico (
  id                  bigint generated always as identity primary key,
  numero              bigint not null unique default nextval('public.os_numero_seq'),
  status              text not null default 'aguardando_autorizacao' check (status in (
                        'aguardando_autorizacao', 'em_andamento', 'aguardando_peca',
                        'pronta', 'entregue', 'cancelada')),
  prioridade          text not null default 'normal' check (prioridade in ('baixa', 'normal', 'alta', 'urgente')),
  cliente_id          bigint not null references public.clientes (id),
  veiculo_id          bigint references public.veiculos (id),
  -- dados da moto no momento da O.S.
  veiculo_modelo      text,
  veiculo_ano         text,
  veiculo_marca       text,
  veiculo_placa       text,
  veiculo_chassi      text,
  veiculo_cor         text,
  veiculo_km          integer,
  acessorios          text,
  observacoes         text,
  defeito             text,      -- reclamação do cliente
  laudo               text,      -- parecer técnico
  tecnico_id          bigint references public.tecnicos (id),   -- técnico responsável pela O.S.
  -- datas
  entrada_em          timestamptz not null default now(),
  pronto_previsao     timestamptz,
  pronto_em           timestamptz,
  saida_em            timestamptz,
  garantia_ate        date,
  autorizada_em       timestamptz,
  estoque_baixado     boolean not null default false,
  -- financeiro
  total_mao_obra      numeric(12, 2) not null default 0,   -- bruto (valor × quantidade/horas)
  total_pecas         numeric(12, 2) not null default 0,   -- bruto
  deslocamento        numeric(12, 2) not null default 0 check (deslocamento >= 0),
  guincho             numeric(12, 2) not null default 0 check (guincho >= 0),
  outros              numeric(12, 2) not null default 0 check (outros >= 0),
  desconto_itens      numeric(12, 2) not null default 0,
  desconto            numeric(12, 2) not null default 0 check (desconto >= 0),
  total               numeric(12, 2) not null default 0 check (total >= 0),
  adiantamento        numeric(12, 2) not null default 0,
  token_publico       uuid not null default gen_random_uuid() unique,
  cancelada_em        timestamptz,
  cancelado_por       uuid references auth.users (id),
  motivo_cancelamento text,
  criado_por          uuid default auth.uid() references auth.users (id),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index os_status_idx on public.ordens_servico (status, entrada_em desc);
create index os_entrada_idx on public.ordens_servico (entrada_em desc);
create index os_cliente_idx on public.ordens_servico (cliente_id);
create index os_tecnico_idx on public.ordens_servico (tecnico_id);
create index os_placa_idx on public.ordens_servico (veiculo_placa);
create trigger os_updated_at before update on public.ordens_servico
  for each row execute function public.tg_set_updated_at();

create table public.os_servicos (
  id             bigint generated always as identity primary key,
  os_id          bigint not null references public.ordens_servico (id) on delete cascade,
  ordem          int not null,
  servico_id     bigint references public.servicos (id),
  descricao      text not null,
  cobranca       text not null check (cobranca in ('hora', 'servico')),
  data           date not null default current_date,
  quantidade     numeric(10, 2) not null check (quantidade > 0),   -- por hora: nº de horas
  hora_termino   time,
  valor_unitario numeric(12, 2) not null check (valor_unitario >= 0),
  desconto       numeric(12, 2) not null default 0 check (desconto >= 0),
  total          numeric(12, 2) not null check (total >= 0),
  tecnico_id     bigint not null references public.tecnicos (id)
);
create index os_servicos_os_idx on public.os_servicos (os_id, ordem);
create index os_servicos_tecnico_idx on public.os_servicos (tecnico_id, data);

create table public.os_pecas (
  id                bigint generated always as identity primary key,
  os_id             bigint not null references public.ordens_servico (id) on delete cascade,
  ordem             int not null,
  produto_id        bigint not null references public.produtos (id),
  descricao         text not null,
  codigo_barras     text,
  numero_fabricante text,
  unidade           text not null default 'UN',
  quantidade        numeric(12, 3) not null check (quantidade > 0),
  preco_unitario    numeric(12, 2) not null check (preco_unitario >= 0),
  desconto          numeric(12, 2) not null default 0 check (desconto >= 0),
  total             numeric(12, 2) not null check (total >= 0),
  custo_unitario    numeric(12, 4) not null default 0,
  tecnico_id        bigint not null references public.tecnicos (id)
);
create index os_pecas_os_idx on public.os_pecas (os_id, ordem);
create index os_pecas_produto_idx on public.os_pecas (produto_id);
create index os_pecas_tecnico_idx on public.os_pecas (tecnico_id);

create table public.os_pagamentos (
  id           bigint generated always as identity primary key,
  os_id        bigint not null references public.ordens_servico (id) on delete cascade,
  forma        text not null check (forma in ('dinheiro', 'pix', 'debito', 'credito', 'boleto', 'outro')),
  valor        numeric(12, 2) not null check (valor > 0),
  parcelas     smallint not null default 1 check (parcelas between 1 and 24),
  adiantamento boolean not null default false,
  usuario_id   uuid default auth.uid() references auth.users (id),
  created_at   timestamptz not null default now()
);
create index os_pagamentos_os_idx on public.os_pagamentos (os_id);

create table public.os_historico (
  id              bigint generated always as identity primary key,
  os_id           bigint not null references public.ordens_servico (id) on delete cascade,
  status_anterior text,
  status_novo     text,
  observacao      text,
  usuario_id      uuid default auth.uid() references auth.users (id),
  created_at      timestamptz not null default now()
);
create index os_historico_os_idx on public.os_historico (os_id, created_at);

-- Lista de O.S. com nomes (respeita RLS de quem consulta)
create view public.vw_os with (security_invoker = true) as
select o.*,
       c.nome as cliente_nome,
       coalesce(c.celular, c.telefone) as cliente_telefone,
       t.nome as tecnico_nome
  from public.ordens_servico o
  join public.clientes c on c.id = o.cliente_id
  left join public.tecnicos t on t.id = o.tecnico_id;

-- ---------------------------------------------------------------------
-- Acesso
-- ---------------------------------------------------------------------
alter table public.tecnicos enable row level security;
alter table public.servicos enable row level security;
alter table public.veiculos enable row level security;
alter table public.ordens_servico enable row level security;
alter table public.os_servicos enable row level security;
alter table public.os_pecas enable row level security;
alter table public.os_pagamentos enable row level security;
alter table public.os_historico enable row level security;

create policy tecnicos_select on public.tecnicos for select to authenticated using (public.usuario_ativo());
create policy tecnicos_insert on public.tecnicos for insert to authenticated with check (public.tem_papel('admin', 'gerente'));
create policy tecnicos_update on public.tecnicos for update to authenticated using (public.tem_papel('admin', 'gerente'));
create policy servicos_select on public.servicos for select to authenticated using (public.usuario_ativo());
create policy servicos_insert on public.servicos for insert to authenticated with check (public.tem_papel('admin', 'gerente'));
create policy servicos_update on public.servicos for update to authenticated using (public.tem_papel('admin', 'gerente'));
create policy veiculos_select on public.veiculos for select to authenticated using (public.usuario_ativo());
create policy os_select on public.ordens_servico for select to authenticated using (public.usuario_ativo());
create policy os_servicos_select on public.os_servicos for select to authenticated using (public.usuario_ativo());
create policy os_pecas_select on public.os_pecas for select to authenticated using (public.usuario_ativo());
create policy os_pagamentos_select on public.os_pagamentos for select to authenticated using (public.usuario_ativo());
create policy os_historico_select on public.os_historico for select to authenticated using (public.usuario_ativo());

revoke delete on public.tecnicos, public.servicos from anon, authenticated;
revoke insert, update, delete on public.veiculos, public.ordens_servico, public.os_servicos, public.os_pecas,
  public.os_pagamentos, public.os_historico from anon, authenticated;
revoke all on public.tecnicos, public.servicos, public.veiculos, public.ordens_servico, public.os_servicos,
  public.os_pecas, public.os_pagamentos, public.os_historico, public.vw_os from anon;

-- ---------------------------------------------------------------------
-- Funções internas
-- ---------------------------------------------------------------------

-- Quantidade de cada produto lançada na O.S. (para calcular diferenças de estoque)
create or replace function public._os_qtd_pecas(p_os_id bigint)
returns jsonb
language sql stable
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(produto_id::text, q), '{}'::jsonb)
    from (select produto_id, sum(quantidade) q from public.os_pecas where os_id = p_os_id group by produto_id) x
$$;

-- Aplica no estoque a diferença entre as peças antes e depois:
-- reserva (aguardando autorização) ou movimenta o saldo (já autorizada)
create or replace function public._os_ajustar_estoque(p_os_id bigint, p_antes jsonb, p_depois jsonb)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_os       public.ordens_servico;
  v_bloqueia boolean := coalesce((public.parametro('bloquear_estoque_negativo'))::boolean, false);
  v_prod     public.produtos;
  r          record;
begin
  select * into v_os from public.ordens_servico where id = p_os_id;
  for r in
    select k::bigint produto_id,
           coalesce((p_depois ->> k)::numeric, 0) - coalesce((p_antes ->> k)::numeric, 0) delta
      from (select jsonb_object_keys(p_antes) k union select jsonb_object_keys(p_depois)) ks
     order by 1
  loop
    continue when r.delta = 0;
    if v_os.estoque_baixado then
      perform public._movimentar_estoque(r.produto_id, -r.delta,
        case when r.delta > 0 then 'os' else 'estorno_os' end, null, 'os', p_os_id,
        'O.S. nº ' || v_os.numero || case when r.delta > 0 then '' else ' (peça retirada)' end);
    else
      if v_bloqueia and r.delta > 0 then
        select * into v_prod from public.produtos where id = r.produto_id for update;
        if v_prod.estoque_atual - v_prod.estoque_reservado < r.delta then
          raise exception 'Estoque insuficiente para "%": disponível %, na O.S. %.',
            v_prod.descricao, v_prod.estoque_atual - v_prod.estoque_reservado, r.delta
            using hint = 'ESTOQUE_INSUFICIENTE';
        end if;
      end if;
      perform public._reservar_estoque(r.produto_id, r.delta);
    end if;
  end loop;
end;
$$;

-- Autorização: tira as peças da reserva e dá baixa no saldo
create or replace function public._os_baixar_estoque(p_os_id bigint)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_os public.ordens_servico;
  r    record;
begin
  select * into v_os from public.ordens_servico where id = p_os_id for update;
  if v_os.estoque_baixado then
    return;
  end if;
  for r in select produto_id, sum(quantidade) q from public.os_pecas where os_id = p_os_id group by produto_id order by 1 loop
    perform public._reservar_estoque(r.produto_id, -r.q);
    perform public._movimentar_estoque(r.produto_id, -r.q, 'os', null, 'os', p_os_id, 'O.S. nº ' || v_os.numero);
  end loop;
  update public.ordens_servico set estoque_baixado = true, autorizada_em = coalesce(autorizada_em, now())
   where id = p_os_id;
end;
$$;

create or replace function public._os_gravar_servicos(p_os_id bigint, p_servicos jsonb)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  r       record;
  v_ordem int := 0;
  v_desc  text;
  v_bruto numeric;
  v_dsc   numeric;
begin
  delete from public.os_servicos where os_id = p_os_id;
  if p_servicos is null or jsonb_typeof(p_servicos) <> 'array' then
    return;
  end if;
  for r in
    select * from jsonb_to_recordset(p_servicos) as x(
      servico_id bigint, descricao text, cobranca text, data date, quantidade numeric,
      hora_termino time, valor_unitario numeric, desconto numeric, tecnico_id bigint)
  loop
    v_ordem := v_ordem + 1;
    v_desc := nullif(trim(coalesce(r.descricao, '')), '');
    if v_desc is null and r.servico_id is not null then
      select descricao into v_desc from public.servicos where id = r.servico_id;
    end if;
    if v_desc is null then
      raise exception 'Informe a descrição do serviço da linha %.', v_ordem;
    end if;
    if r.tecnico_id is null then
      raise exception 'Informe o técnico responsável pelo serviço "%".', v_desc;
    end if;
    if coalesce(r.quantidade, 0) <= 0 then
      raise exception 'Quantidade/horas inválida no serviço "%".', v_desc;
    end if;
    v_bruto := round(coalesce(r.valor_unitario, 0) * r.quantidade, 2);
    v_dsc := round(greatest(coalesce(r.desconto, 0), 0), 2);
    if v_dsc > v_bruto then
      raise exception 'Desconto maior que o valor do serviço "%".', v_desc;
    end if;
    insert into public.os_servicos (os_id, ordem, servico_id, descricao, cobranca, data, quantidade, hora_termino,
                                    valor_unitario, desconto, total, tecnico_id)
    values (p_os_id, v_ordem, r.servico_id, v_desc, coalesce(r.cobranca, 'servico'), coalesce(r.data, current_date),
            r.quantidade, r.hora_termino, coalesce(r.valor_unitario, 0), v_dsc, v_bruto - v_dsc, r.tecnico_id);
  end loop;
end;
$$;

-- Grava as peças: preço do cadastro, mas mantém o preço já combinado das peças que já estavam na O.S.
create or replace function public._os_gravar_pecas(p_os_id bigint, p_pecas jsonb)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_antes  jsonb := public._os_qtd_pecas(p_os_id);
  v_precos jsonb;
  r        record;
  v_prod   public.produtos;
  v_preco  numeric;
  v_bruto  numeric;
  v_dsc    numeric;
  v_ordem  int := 0;
begin
  select coalesce(jsonb_object_agg(produto_id::text, preco_unitario), '{}'::jsonb) into v_precos
    from (select distinct on (produto_id) produto_id, preco_unitario from public.os_pecas
           where os_id = p_os_id order by produto_id, ordem) x;

  delete from public.os_pecas where os_id = p_os_id;

  if p_pecas is not null and jsonb_typeof(p_pecas) = 'array' then
    for r in select * from jsonb_to_recordset(p_pecas) as x(produto_id bigint, quantidade numeric, desconto numeric, tecnico_id bigint)
    loop
      v_ordem := v_ordem + 1;
      select * into v_prod from public.produtos where id = r.produto_id;
      if not found then
        raise exception 'Produto % não encontrado.', r.produto_id;
      end if;
      if r.tecnico_id is null then
        raise exception 'Informe o técnico responsável pela peça "%".', v_prod.descricao;
      end if;
      if coalesce(r.quantidade, 0) <= 0 then
        raise exception 'Quantidade inválida para "%".', v_prod.descricao;
      end if;
      v_preco := coalesce((v_precos ->> r.produto_id::text)::numeric, v_prod.preco_venda);
      v_bruto := round(v_preco * r.quantidade, 2);
      v_dsc := round(greatest(coalesce(r.desconto, 0), 0), 2);
      if v_dsc > v_bruto then
        raise exception 'Desconto maior que o valor da peça "%".', v_prod.descricao;
      end if;
      insert into public.os_pecas (os_id, ordem, produto_id, descricao, codigo_barras, numero_fabricante, unidade,
                                   quantidade, preco_unitario, desconto, total, custo_unitario, tecnico_id)
      values (p_os_id, v_ordem, v_prod.id, v_prod.descricao, v_prod.codigo_barras, v_prod.numero_fabricante, v_prod.unidade,
              r.quantidade, v_preco, v_dsc, v_bruto - v_dsc, v_prod.custo_medio, r.tecnico_id);
    end loop;
  end if;

  perform public._os_ajustar_estoque(p_os_id, v_antes, public._os_qtd_pecas(p_os_id));
end;
$$;

-- Recalcula o resumo financeiro e aplica o limite de desconto (balcão e mecânico)
create or replace function public._os_totalizar(p_os_id bigint)
returns public.ordens_servico
language plpgsql security definer
set search_path = ''
as $$
declare
  v_os    public.ordens_servico;
  v_mo    numeric;
  v_mod   numeric;
  v_pc    numeric;
  v_pcd   numeric;
  v_bruto numeric;
  v_desc  numeric;
  v_lim   numeric;
begin
  select * into v_os from public.ordens_servico where id = p_os_id;
  select coalesce(sum(round(valor_unitario * quantidade, 2)), 0), coalesce(sum(desconto), 0) into v_mo, v_mod
    from public.os_servicos where os_id = p_os_id;
  select coalesce(sum(round(preco_unitario * quantidade, 2)), 0), coalesce(sum(desconto), 0) into v_pc, v_pcd
    from public.os_pecas where os_id = p_os_id;

  v_bruto := v_mo + v_pc + v_os.deslocamento + v_os.guincho + v_os.outros;
  v_desc := v_mod + v_pcd + v_os.desconto;
  if v_bruto - v_desc < 0 then
    raise exception 'Os descontos não podem ser maiores que o total da O.S.';
  end if;
  if public.papel_atual() in ('balcao', 'mecanico') and v_bruto > 0 then
    v_lim := coalesce((public.parametro('desconto_max_percentual_balcao'))::numeric, 0);
    if v_desc / v_bruto * 100 > v_lim + 0.001 then
      raise exception '%', format('Desconto de %s%% acima do limite de %s%%. Peça a um gerente.',
        round(v_desc / v_bruto * 100, 1), v_lim) using hint = 'DESCONTO_ACIMA_LIMITE';
    end if;
  end if;

  update public.ordens_servico
     set total_mao_obra = v_mo, total_pecas = v_pc, desconto_itens = v_mod + v_pcd, total = v_bruto - v_desc,
         adiantamento = (select coalesce(sum(valor), 0) from public.os_pagamentos where os_id = p_os_id and adiantamento)
   where id = p_os_id
  returning * into v_os;
  return v_os;
end;
$$;

create or replace function public._os_registrar_historico(p_os_id bigint, p_de text, p_para text, p_obs text)
returns void
language sql security definer
set search_path = ''
as $$
  insert into public.os_historico (os_id, status_anterior, status_novo, observacao)
  values (p_os_id, p_de, p_para, nullif(trim(coalesce(p_obs, '')), ''))
$$;

create or replace function public._os_mudar_status(p_id bigint, p_status text, p_obs text)
returns public.ordens_servico
language plpgsql security definer
set search_path = ''
as $$
declare
  v_os public.ordens_servico;
begin
  select * into v_os from public.ordens_servico where id = p_id for update;
  if not found then
    raise exception 'O.S. não encontrada.';
  end if;
  if v_os.status in ('entregue', 'cancelada') then
    raise exception 'A O.S. nº % já está % e não muda mais de situação.', v_os.numero,
      case v_os.status when 'entregue' then 'entregue' else 'cancelada' end;
  end if;
  if p_status not in ('aguardando_autorizacao', 'em_andamento', 'aguardando_peca', 'pronta') then
    raise exception 'Situação inválida. Use "Entregar" ou "Cancelar" para encerrar a O.S.';
  end if;
  if p_status = v_os.status then
    return v_os;
  end if;
  if p_status = 'aguardando_autorizacao' and v_os.estoque_baixado then
    raise exception 'O.S. já autorizada: as peças já saíram do estoque.';
  end if;

  -- qualquer situação além de "aguardando autorização" significa serviço autorizado
  if p_status <> 'aguardando_autorizacao' then
    perform public._os_baixar_estoque(p_id);
  end if;

  perform public._os_registrar_historico(p_id, v_os.status, p_status, p_obs);
  update public.ordens_servico
     set status = p_status,
         pronto_em = case when p_status = 'pronta' then coalesce(pronto_em, now()) else pronto_em end
   where id = p_id
  returning * into v_os;
  return v_os;
end;
$$;

revoke all on function public._os_qtd_pecas(bigint) from public, anon, authenticated;
revoke all on function public._os_ajustar_estoque(bigint, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public._os_baixar_estoque(bigint) from public, anon, authenticated;
revoke all on function public._os_gravar_servicos(bigint, jsonb) from public, anon, authenticated;
revoke all on function public._os_gravar_pecas(bigint, jsonb) from public, anon, authenticated;
revoke all on function public._os_totalizar(bigint) from public, anon, authenticated;
revoke all on function public._os_registrar_historico(bigint, text, text, text) from public, anon, authenticated;
revoke all on function public._os_mudar_status(bigint, text, text) from public, anon, authenticated;
revoke all on function public.tg_veiculo_normaliza() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- RPC: gravar O.S. (criar / alterar)
--  p_dados: { cliente_id, status (só na criação), prioridade, tecnico_id, entrada_em, pronto_previsao,
--             garantia_ate, veiculo_id, veiculo: {modelo, ano, marca, placa, chassi, cor, km},
--             acessorios, observacoes, defeito, laudo, deslocamento, guincho, outros, desconto }
--  p_servicos: [{ servico_id, descricao, cobranca, data, quantidade, hora_termino, valor_unitario, desconto, tecnico_id }]
--  p_pecas:    [{ produto_id, quantidade, desconto, tecnico_id }]
-- ---------------------------------------------------------------------
create or replace function public.salvar_os(p_id bigint, p_dados jsonb, p_servicos jsonb, p_pecas jsonb)
returns public.ordens_servico
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id      bigint := p_id;
  v_os      public.ordens_servico;
  v_cliente bigint := nullif(p_dados ->> 'cliente_id', '')::bigint;
  v_vei     jsonb := coalesce(p_dados -> 'veiculo', '{}'::jsonb);
  v_vei_id  bigint := nullif(p_dados ->> 'veiculo_id', '')::bigint;
  v_placa   text := public.f_normaliza_placa(v_vei ->> 'placa');
  v_modelo  text := nullif(trim(coalesce(v_vei ->> 'modelo', '')), '');
  v_status  text := coalesce(nullif(p_dados ->> 'status', ''), 'aguardando_autorizacao');
  v_novo    boolean := p_id is null;
  v_km      integer := nullif(regexp_replace(coalesce(v_vei ->> 'km', ''), '\D', '', 'g'), '')::integer;
begin
  perform public.exigir_papel('admin', 'gerente', 'balcao', 'mecanico');
  if v_cliente is null then
    raise exception 'Informe o cliente da O.S.';
  end if;
  if not exists (select 1 from public.clientes where id = v_cliente) then
    raise exception 'Cliente não encontrado.';
  end if;

  if not v_novo then
    select * into v_os from public.ordens_servico where id = v_id for update;
    if not found then
      raise exception 'O.S. não encontrada.';
    end if;
    if v_os.status in ('entregue', 'cancelada') then
      raise exception 'A O.S. nº % está % e não pode ser alterada.', v_os.numero,
        case v_os.status when 'entregue' then 'entregue' else 'cancelada' end;
    end if;
  end if;

  -- Moto do cliente: atualiza a escolhida, a de mesma placa, ou cadastra uma nova
  if v_vei_id is not null and not exists (select 1 from public.veiculos where id = v_vei_id and cliente_id = v_cliente) then
    v_vei_id := null;
  end if;
  if v_vei_id is null and v_placa is not null then
    select id into v_vei_id from public.veiculos where cliente_id = v_cliente and placa = v_placa order by id desc limit 1;
  end if;
  if v_vei_id is not null then
    update public.veiculos
       set modelo = coalesce(v_modelo, modelo), ano = nullif(trim(coalesce(v_vei ->> 'ano', '')), ''),
           marca = nullif(trim(coalesce(v_vei ->> 'marca', '')), ''), placa = v_placa,
           chassi = v_vei ->> 'chassi', cor = nullif(trim(coalesce(v_vei ->> 'cor', '')), ''),
           km = coalesce(v_km, km)
     where id = v_vei_id;
  elsif v_modelo is not null then
    insert into public.veiculos (cliente_id, modelo, ano, marca, placa, chassi, cor, km)
    values (v_cliente, v_modelo, nullif(trim(coalesce(v_vei ->> 'ano', '')), ''), nullif(trim(coalesce(v_vei ->> 'marca', '')), ''),
            v_placa, v_vei ->> 'chassi', nullif(trim(coalesce(v_vei ->> 'cor', '')), ''), v_km)
    returning id into v_vei_id;
  end if;

  if v_novo then
    insert into public.ordens_servico (cliente_id, entrada_em) values (v_cliente, coalesce(nullif(p_dados ->> 'entrada_em', '')::timestamptz, now()))
    returning id into v_id;
    perform public._os_registrar_historico(v_id, null, 'aguardando_autorizacao', 'O.S. aberta');
  end if;

  update public.ordens_servico o
     set cliente_id = v_cliente,
         prioridade = coalesce(nullif(p_dados ->> 'prioridade', ''), o.prioridade),
         tecnico_id = nullif(p_dados ->> 'tecnico_id', '')::bigint,
         entrada_em = coalesce(nullif(p_dados ->> 'entrada_em', '')::timestamptz, o.entrada_em),
         pronto_previsao = nullif(p_dados ->> 'pronto_previsao', '')::timestamptz,
         garantia_ate = nullif(p_dados ->> 'garantia_ate', '')::date,
         veiculo_id = v_vei_id,
         veiculo_modelo = v_modelo,
         veiculo_ano = nullif(trim(coalesce(v_vei ->> 'ano', '')), ''),
         veiculo_marca = nullif(trim(coalesce(v_vei ->> 'marca', '')), ''),
         veiculo_placa = v_placa,
         veiculo_chassi = nullif(upper(trim(coalesce(v_vei ->> 'chassi', ''))), ''),
         veiculo_cor = nullif(trim(coalesce(v_vei ->> 'cor', '')), ''),
         veiculo_km = v_km,
         acessorios = nullif(trim(coalesce(p_dados ->> 'acessorios', '')), ''),
         observacoes = nullif(trim(coalesce(p_dados ->> 'observacoes', '')), ''),
         defeito = nullif(trim(coalesce(p_dados ->> 'defeito', '')), ''),
         laudo = nullif(trim(coalesce(p_dados ->> 'laudo', '')), ''),
         deslocamento = round(greatest(coalesce((p_dados ->> 'deslocamento')::numeric, 0), 0), 2),
         guincho = round(greatest(coalesce((p_dados ->> 'guincho')::numeric, 0), 0), 2),
         outros = round(greatest(coalesce((p_dados ->> 'outros')::numeric, 0), 0), 2),
         desconto = round(greatest(coalesce((p_dados ->> 'desconto')::numeric, 0), 0), 2)
   where o.id = v_id;

  perform public._os_gravar_servicos(v_id, p_servicos);
  perform public._os_gravar_pecas(v_id, p_pecas);
  v_os := public._os_totalizar(v_id);

  if v_novo and v_status <> 'aguardando_autorizacao' then
    v_os := public._os_mudar_status(v_id, v_status, 'Autorizada na abertura');
  end if;
  return v_os;
end;
$$;

create or replace function public.mudar_status_os(p_id bigint, p_status text, p_observacao text default null)
returns public.ordens_servico
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.exigir_papel('admin', 'gerente', 'balcao', 'mecanico');
  return public._os_mudar_status(p_id, p_status, p_observacao);
end;
$$;

-- Adiantamento (sinal) pago pelo cliente
create or replace function public.registrar_adiantamento_os(p_id bigint, p_forma text, p_valor numeric, p_parcelas int default 1)
returns public.ordens_servico
language plpgsql security definer
set search_path = ''
as $$
declare
  v_os public.ordens_servico;
begin
  perform public.exigir_papel('admin', 'gerente', 'balcao');
  select * into v_os from public.ordens_servico where id = p_id for update;
  if not found then
    raise exception 'O.S. não encontrada.';
  end if;
  if v_os.status in ('entregue', 'cancelada') then
    raise exception 'A O.S. nº % já foi encerrada.', v_os.numero;
  end if;
  if coalesce(p_valor, 0) <= 0 then
    raise exception 'Informe o valor do adiantamento.';
  end if;
  insert into public.os_pagamentos (os_id, forma, valor, parcelas, adiantamento)
  values (p_id, p_forma, round(p_valor, 2), coalesce(p_parcelas, 1), true);
  perform public._os_registrar_historico(p_id, null, null,
    format('Adiantamento de R$ %s (%s)', to_char(round(p_valor, 2), 'FM999G999G990D00'), p_forma));
  return public._os_totalizar(p_id);
end;
$$;

-- Entrega da moto: recebe o restante, fecha a O.S. e calcula a garantia
create or replace function public.entregar_os(p_id bigint, p_pagamentos jsonb)
returns public.ordens_servico
language plpgsql security definer
set search_path = ''
as $$
declare
  v_os       public.ordens_servico;
  v_restante numeric;
  v_pago     numeric;
begin
  perform public.exigir_papel('admin', 'gerente', 'balcao');
  select * into v_os from public.ordens_servico where id = p_id for update;
  if not found then
    raise exception 'O.S. não encontrada.';
  end if;
  if v_os.status in ('entregue', 'cancelada') then
    raise exception 'A O.S. nº % já foi encerrada.', v_os.numero;
  end if;

  perform public._os_baixar_estoque(p_id);   -- entregar implica serviço autorizado
  v_os := public._os_totalizar(p_id);
  v_restante := v_os.total - v_os.adiantamento;
  if v_restante < -0.009 then
    raise exception 'O adiantamento (R$ %) é maior que o total da O.S. (R$ %). Ajuste antes de entregar.', v_os.adiantamento, v_os.total;
  end if;

  if p_pagamentos is not null and jsonb_typeof(p_pagamentos) = 'array' then
    insert into public.os_pagamentos (os_id, forma, valor, parcelas, adiantamento)
    select p_id, x.forma, round(x.valor, 2), coalesce(x.parcelas, 1), false
      from jsonb_to_recordset(p_pagamentos) as x(forma text, valor numeric, parcelas smallint)
     where coalesce(x.valor, 0) > 0;
  end if;
  select coalesce(sum(valor), 0) into v_pago from public.os_pagamentos where os_id = p_id and not adiantamento;
  if abs(v_pago - greatest(v_restante, 0)) > 0.009 then
    raise exception 'Pagamentos (R$ %) diferentes do valor a receber (R$ %).', v_pago, greatest(v_restante, 0);
  end if;

  perform public._os_registrar_historico(p_id, v_os.status, 'entregue', 'Moto entregue ao cliente');
  update public.ordens_servico
     set status = 'entregue', saida_em = now(), pronto_em = coalesce(pronto_em, now()),
         garantia_ate = coalesce(garantia_ate, current_date + coalesce((public.parametro('garantia_dias_padrao'))::int, 90))
   where id = p_id
  returning * into v_os;
  return v_os;
end;
$$;

create or replace function public.cancelar_os(p_id bigint, p_motivo text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_os public.ordens_servico;
  r    record;
begin
  select * into v_os from public.ordens_servico where id = p_id for update;
  if not found then
    raise exception 'O.S. não encontrada.';
  end if;
  -- antes da autorização o balcão pode cancelar; depois (peças já baixadas), só gerente/admin
  if v_os.estoque_baixado or v_os.status = 'entregue' then
    perform public.exigir_papel('admin', 'gerente');
  else
    perform public.exigir_papel('admin', 'gerente', 'balcao');
  end if;
  if coalesce(trim(p_motivo), '') = '' then
    raise exception 'Informe o motivo do cancelamento.';
  end if;
  if v_os.status = 'cancelada' then
    raise exception 'Esta O.S. já está cancelada.';
  end if;

  for r in select produto_id, sum(quantidade) q from public.os_pecas where os_id = p_id group by produto_id order by 1 loop
    if v_os.estoque_baixado then
      perform public._movimentar_estoque(r.produto_id, r.q, 'estorno_os', null, 'os', p_id,
        'Cancelamento da O.S. nº ' || v_os.numero || ': ' || trim(p_motivo));
    else
      perform public._reservar_estoque(r.produto_id, -r.q);
    end if;
  end loop;

  update public.ordens_servico
     set status = 'cancelada', cancelada_em = now(), cancelado_por = auth.uid(), motivo_cancelamento = trim(p_motivo)
   where id = p_id;
  perform public._os_registrar_historico(p_id, v_os.status, 'cancelada', trim(p_motivo));
end;
$$;

-- O.S. para o cliente (link do WhatsApp). Acesso só por token.
create or replace function public.os_publica(p_token uuid)
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'loja', (select jsonb_build_object(
               'nome_fantasia', c.nome_fantasia, 'razao_social', c.razao_social, 'cnpj', c.cnpj,
               'endereco', c.endereco, 'numero', c.numero, 'bairro', c.bairro, 'cidade', c.cidade, 'uf', c.uf,
               'telefone', c.telefone, 'whatsapp', c.whatsapp, 'email', c.email)
             from public.configuracoes c where c.id = 1),
    'os', jsonb_build_object(
      'numero', o.numero, 'status', o.status, 'entrada_em', o.entrada_em, 'pronto_previsao', o.pronto_previsao,
      'saida_em', o.saida_em, 'garantia_ate', o.garantia_ate,
      'cliente', cl.nome,
      'veiculo', concat_ws(' ', o.veiculo_modelo, o.veiculo_ano), 'placa', o.veiculo_placa, 'km', o.veiculo_km,
      'defeito', o.defeito, 'laudo', o.laudo,
      'total_mao_obra', o.total_mao_obra, 'total_pecas', o.total_pecas, 'deslocamento', o.deslocamento,
      'guincho', o.guincho, 'outros', o.outros, 'descontos', o.desconto_itens + o.desconto,
      'adiantamento', o.adiantamento, 'total', o.total),
    'servicos', coalesce((select jsonb_agg(jsonb_build_object(
               'descricao', s.descricao, 'cobranca', s.cobranca, 'quantidade', s.quantidade,
               'valor_unitario', s.valor_unitario, 'desconto', s.desconto, 'total', s.total) order by s.ordem)
             from public.os_servicos s where s.os_id = o.id), '[]'::jsonb),
    'pecas', coalesce((select jsonb_agg(jsonb_build_object(
               'descricao', p.descricao, 'numero_fabricante', p.numero_fabricante, 'unidade', p.unidade,
               'quantidade', p.quantidade, 'preco_unitario', p.preco_unitario, 'desconto', p.desconto, 'total', p.total)
               order by p.ordem)
             from public.os_pecas p where p.os_id = o.id), '[]'::jsonb)
  )
  from public.ordens_servico o
  join public.clientes cl on cl.id = o.cliente_id
  where o.token_publico = p_token
$$;

-- Permissões das funções
revoke execute on function public.salvar_os(bigint, jsonb, jsonb, jsonb) from public, anon;
revoke execute on function public.mudar_status_os(bigint, text, text) from public, anon;
revoke execute on function public.registrar_adiantamento_os(bigint, text, numeric, int) from public, anon;
revoke execute on function public.entregar_os(bigint, jsonb) from public, anon;
revoke execute on function public.cancelar_os(bigint, text) from public, anon;
revoke execute on function public.f_normaliza_placa(text) from public, anon;
grant execute on function public.salvar_os(bigint, jsonb, jsonb, jsonb) to authenticated;
grant execute on function public.mudar_status_os(bigint, text, text) to authenticated;
grant execute on function public.registrar_adiantamento_os(bigint, text, numeric, int) to authenticated;
grant execute on function public.entregar_os(bigint, jsonb) to authenticated;
grant execute on function public.cancelar_os(bigint, text) to authenticated;
grant execute on function public.f_normaliza_placa(text) to authenticated;
grant execute on function public.os_publica(uuid) to anon, authenticated;
