-- =====================================================================
-- Fase 6: Fiscal — notas separadas
--  - Peças/produtos: NF-e (modelo 55) ou NFC-e (modelo 65)
--  - Serviços (mão de obra da O.S.): NFS-e
-- A emissão é feita pelo provedor configurado na implantação (servidor);
-- aqui ficam os parâmetros fiscais e o registro de cada documento.
-- =====================================================================

alter table public.configuracoes add column fiscal jsonb not null default jsonb_build_object(
  'regime_tributario', 1,                 -- 1 Simples Nacional, 2 Simples (excesso), 3 Regime normal, 4 MEI
  'natureza_operacao', 'Venda de mercadoria',
  'cfop_dentro_estado', '5102',
  'cfop_fora_estado', '6102',
  'icms_situacao_padrao', '102',          -- CSOSN (Simples) ou CST (regime normal)
  'pis_cofins_situacao', '49',
  'informacoes_complementares', '',
  'nfse_layout', 'nacional',              -- nacional (padrão nacional) | municipal
  'nfse_item_lista_servico', '14.01',     -- LC 116: manutenção de veículos
  'nfse_codigo_tributacao_nacional', '140101',
  'nfse_codigo_tributario_municipio', '',
  'nfse_aliquota_iss', 0,
  'nfse_codigo_cnae', '',
  'nfse_serie_dps', 1,
  'nfse_incluir_extras', true             -- deslocamento, guincho e outros entram na NFS-e
);

-- Numeração da DPS (NFS-e padrão nacional)
create sequence public.nfse_dps_numero_seq start 1;

create table public.documentos_fiscais (
  id                  bigint generated always as identity primary key,
  tipo                text not null check (tipo in ('nfe', 'nfce', 'nfse')),
  rota                text not null check (rota in ('nfe', 'nfce', 'nfse', 'nfsen')),
  origem_tipo         text not null check (origem_tipo in ('venda', 'os')),
  origem_id           bigint not null,
  referencia          text not null unique,          -- identificação no provedor
  status              text not null default 'processando' check (status in ('processando', 'autorizado', 'erro', 'cancelado')),
  ambiente            text not null check (ambiente in ('homologacao', 'producao', 'simulacao')),
  provedor            text not null,
  cliente_id          bigint references public.clientes (id),
  valor               numeric(12, 2) not null default 0,
  numero              text,
  serie               text,
  chave               text,
  protocolo           text,
  codigo_verificacao  text,
  numero_dps          bigint,
  url_danfe           text,
  url_xml             text,
  mensagem            text,
  payload             jsonb,
  resposta            jsonb,
  cancelado_em        timestamptz,
  motivo_cancelamento text,
  emitido_por         uuid default auth.uid() references auth.users (id),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
-- Uma nota de produtos e uma de serviços válidas (ou em processamento) por venda/O.S. em cada ambiente
create unique index documentos_fiscais_ativo_uk on public.documentos_fiscais (origem_tipo, origem_id, (tipo = 'nfse'), ambiente)
  where status in ('processando', 'autorizado');
create index documentos_fiscais_origem_idx on public.documentos_fiscais (origem_tipo, origem_id);
create index documentos_fiscais_data_idx on public.documentos_fiscais (created_at desc);
create trigger documentos_fiscais_updated_at before update on public.documentos_fiscais
  for each row execute function public.tg_set_updated_at();

alter table public.documentos_fiscais enable row level security;
create policy documentos_fiscais_select on public.documentos_fiscais for select to authenticated
  using (public.tem_papel('admin', 'gerente', 'balcao'));
revoke insert, update, delete on public.documentos_fiscais from anon, authenticated;
revoke all on public.documentos_fiscais from anon;

-- ---------------------------------------------------------------------
-- RPC: reserva o registro do documento antes de enviar ao provedor
-- ---------------------------------------------------------------------
create or replace function public.iniciar_documento_fiscal(
  p_tipo text, p_rota text, p_origem_tipo text, p_origem_id bigint,
  p_valor numeric, p_ambiente text, p_provedor text)
returns public.documentos_fiscais
language plpgsql security definer
set search_path = ''
as $$
declare
  v_cliente bigint;
  v_status text;
  v_tipo_venda text;
  v_numero bigint;
  v_n int;
  v_doc public.documentos_fiscais;
  v_rotulo text := case p_tipo when 'nfe' then 'NF-e' when 'nfce' then 'NFC-e' else 'NFS-e' end;
  v_origem text;
begin
  perform public.exigir_papel('admin', 'gerente', 'balcao');
  if p_tipo not in ('nfe', 'nfce', 'nfse') or p_origem_tipo not in ('venda', 'os') then
    raise exception 'Tipo de documento inválido.';
  end if;
  if (p_tipo = 'nfse') <> (p_rota in ('nfse', 'nfsen')) then
    raise exception 'Rota do documento inválida.';
  end if;
  if coalesce(p_valor, 0) <= 0 then
    raise exception 'Não há valor para a %.', v_rotulo;
  end if;

  if p_origem_tipo = 'venda' then
    select status, tipo, cliente_id, numero into v_status, v_tipo_venda, v_cliente, v_numero
      from public.vendas where id = p_origem_id for update;
    if not found or v_tipo_venda = 'orcamento' then
      raise exception 'Venda não encontrada.';
    end if;
    if v_status <> 'finalizada' then
      raise exception 'Só é possível emitir nota de venda finalizada.';
    end if;
    if p_tipo = 'nfse' then
      raise exception 'Venda de balcão não tem serviço: emita NF-e ou NFC-e.';
    end if;
    if p_tipo = 'nfe' and v_cliente is null then
      raise exception 'A NF-e exige o cliente identificado. Para venda direta, emita NFC-e.';
    end if;
    v_origem := format('venda nº %s', v_numero);
  else
    select status, cliente_id, numero into v_status, v_cliente, v_numero
      from public.ordens_servico where id = p_origem_id for update;
    if not found then
      raise exception 'O.S. não encontrada.';
    end if;
    if v_status <> 'entregue' then
      raise exception 'Emita as notas da O.S. depois de entregar a moto (O.S. encerrada).';
    end if;
    v_origem := format('O.S. nº %s', v_numero);
  end if;

  if exists (select 1 from public.documentos_fiscais d
              where d.origem_tipo = p_origem_tipo and d.origem_id = p_origem_id
                and (d.tipo = 'nfse') = (p_tipo = 'nfse') and d.ambiente = p_ambiente
                and d.status in ('processando', 'autorizado')) then
    raise exception 'Já existe nota de % autorizada ou em processamento para a %.',
      case when p_tipo = 'nfse' then 'serviços' else 'produtos' end, v_origem;
  end if;

  select count(*) + 1 into v_n from public.documentos_fiscais where origem_tipo = p_origem_tipo and origem_id = p_origem_id and tipo = p_tipo;
  insert into public.documentos_fiscais (tipo, rota, origem_tipo, origem_id, referencia, ambiente, provedor, cliente_id, valor, numero_dps)
  values (p_tipo, p_rota, p_origem_tipo, p_origem_id,
          format('mm-%s-%s-%s-%s%s', p_tipo, p_origem_tipo, p_origem_id, v_n, case when p_ambiente = 'producao' then '' else '-' || left(p_ambiente, 1) end),
          p_ambiente, p_provedor, v_cliente, round(p_valor, 2),
          case when p_rota = 'nfsen' then nextval('public.nfse_dps_numero_seq') end)
  returning * into v_doc;
  return v_doc;
end;
$$;

-- ---------------------------------------------------------------------
-- RPC: grava o retorno do provedor (emissão, consulta ou cancelamento)
-- ---------------------------------------------------------------------
create or replace function public.atualizar_documento_fiscal(p_id bigint, p_dados jsonb)
returns public.documentos_fiscais
language plpgsql security definer
set search_path = ''
as $$
declare
  v_doc public.documentos_fiscais;
  v_status text := p_dados->>'status';
begin
  perform public.exigir_papel('admin', 'gerente', 'balcao');
  select * into v_doc from public.documentos_fiscais where id = p_id for update;
  if not found then
    raise exception 'Documento fiscal não encontrado.';
  end if;
  if v_doc.status = 'cancelado' then
    raise exception 'Documento já cancelado.';
  end if;
  if v_status is not null and v_status not in ('processando', 'autorizado', 'erro', 'cancelado') then
    raise exception 'Situação inválida.';
  end if;
  if v_status = 'cancelado' and coalesce(length(trim(p_dados->>'motivo_cancelamento')), 0) < 15 then
    raise exception 'O motivo do cancelamento deve ter pelo menos 15 caracteres.';
  end if;
  update public.documentos_fiscais
     set status = coalesce(v_status, status),
         numero = coalesce(p_dados->>'numero', numero),
         serie = coalesce(p_dados->>'serie', serie),
         chave = coalesce(p_dados->>'chave', chave),
         protocolo = coalesce(p_dados->>'protocolo', protocolo),
         codigo_verificacao = coalesce(p_dados->>'codigo_verificacao', codigo_verificacao),
         url_danfe = coalesce(p_dados->>'url_danfe', url_danfe),
         url_xml = coalesce(p_dados->>'url_xml', url_xml),
         mensagem = case when p_dados ? 'mensagem' then p_dados->>'mensagem' else mensagem end,
         payload = coalesce(p_dados->'payload', payload),
         resposta = coalesce(p_dados->'resposta', resposta),
         cancelado_em = case when v_status = 'cancelado' then now() else cancelado_em end,
         motivo_cancelamento = case when v_status = 'cancelado' then trim(p_dados->>'motivo_cancelamento') else motivo_cancelamento end
   where id = p_id
  returning * into v_doc;
  return v_doc;
end;
$$;

-- ---------------------------------------------------------------------
-- Pendências: vendas e O.S. encerradas que ainda não têm nota
-- ---------------------------------------------------------------------
create or replace function public.pendencias_fiscais(p_de date, p_ambiente text, p_todas boolean default false)
returns table (origem_tipo text, origem_id bigint, numero bigint, data timestamptz, cliente_id bigint, cliente_nome text,
               valor_produtos numeric, valor_servicos numeric, falta_produtos boolean, falta_servicos boolean, solicitada boolean)
language sql stable security definer
set search_path = ''
as $$
  with docs as (
    select d.origem_tipo, d.origem_id,
           bool_or(d.tipo <> 'nfse') as tem_produtos, bool_or(d.tipo = 'nfse') as tem_servicos
      from public.documentos_fiscais d
     where d.ambiente = p_ambiente and d.status in ('processando', 'autorizado')
     group by 1, 2
  ), base as (
    select 'venda'::text t, v.id, v.numero, v.finalizada_em dt, v.cliente_id, c.nome, v.total vp, 0::numeric vs, v.nota_solicitada sol
      from public.vendas v
      left join public.clientes c on c.id = v.cliente_id
     where public.tem_papel('admin', 'gerente', 'balcao')
       and v.tipo in ('venda', 'direta') and v.status = 'finalizada'
       and v.finalizada_em >= p_de::timestamp at time zone 'America/Sao_Paulo'
       and (p_todas or v.nota_solicitada)
    union all
    select 'os', o.id, o.numero, o.saida_em, o.cliente_id, c.nome,
           (select coalesce(sum(p.total), 0) from public.os_pecas p where p.os_id = o.id),
           (select coalesce(sum(s.total), 0) from public.os_servicos s where s.os_id = o.id),
           true
      from public.ordens_servico o
      join public.clientes c on c.id = o.cliente_id
     where public.tem_papel('admin', 'gerente', 'balcao')
       and o.status = 'entregue' and o.saida_em >= p_de::timestamp at time zone 'America/Sao_Paulo'
  )
  select b.t, b.id, b.numero, b.dt, b.cliente_id, b.nome, b.vp, b.vs,
         b.vp > 0 and not coalesce(d.tem_produtos, false),
         b.vs > 0 and not coalesce(d.tem_servicos, false),
         b.sol
    from base b
    left join docs d on d.origem_tipo = b.t and d.origem_id = b.id
   where (b.vp > 0 and not coalesce(d.tem_produtos, false)) or (b.vs > 0 and not coalesce(d.tem_servicos, false))
   order by b.dt desc
$$;

revoke execute on function public.iniciar_documento_fiscal(text, text, text, bigint, numeric, text, text) from public, anon;
revoke execute on function public.atualizar_documento_fiscal(bigint, jsonb) from public, anon;
revoke execute on function public.pendencias_fiscais(date, text, boolean) from public, anon;
grant execute on function public.iniciar_documento_fiscal(text, text, text, bigint, numeric, text, text) to authenticated;
grant execute on function public.atualizar_documento_fiscal(bigint, jsonb) to authenticated;
grant execute on function public.pendencias_fiscais(date, text, boolean) to authenticated;
