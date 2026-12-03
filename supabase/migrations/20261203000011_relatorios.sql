-- =====================================================================
-- Fase 7: Relatórios gerenciais (DRE e comissões)
-- Datas no fuso da loja (America/Sao_Paulo). Somente admin e gerente.
--  - Vendas: data de finalização; O.S.: data de entrega (saída)
--  - Vendas/O.S. canceladas não entram
-- =====================================================================

-- Comissões por técnico: sobre o valor líquido de cada serviço e de cada peça
-- lançados para ele nas O.S. entregues no período (percentual do cadastro do técnico).
create or replace function public.relatorio_comissoes(p_de date, p_ate date)
returns table (tecnico_id bigint, tecnico text, os_id bigint, os_numero bigint, data timestamptz, tipo text,
               descricao text, quantidade numeric, base numeric, percentual numeric, comissao numeric)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.exigir_papel('admin', 'gerente');
  return query
  with os as (
    select o.id, o.numero, o.saida_em
      from public.ordens_servico o
     where o.status = 'entregue'
       and o.saida_em >= p_de::timestamp at time zone 'America/Sao_Paulo'
       and o.saida_em < (p_ate + 1)::timestamp at time zone 'America/Sao_Paulo'
  )
  select t.id, t.nome, os.id, os.numero, os.saida_em, 'servico'::text, s.descricao, s.quantidade, s.total,
         t.comissao_servico_pct, round(s.total * t.comissao_servico_pct / 100, 2)
    from os join public.os_servicos s on s.os_id = os.id join public.tecnicos t on t.id = s.tecnico_id
  union all
  select t.id, t.nome, os.id, os.numero, os.saida_em, 'peca'::text, p.descricao, p.quantidade, p.total,
         t.comissao_peca_pct, round(p.total * t.comissao_peca_pct / 100, 2)
    from os join public.os_pecas p on p.os_id = os.id join public.tecnicos t on t.id = p.tecnico_id
  order by 2, 5, 4;
end;
$$;

-- DRE gerencial: por mês do período e total
create or replace function public.relatorio_dre(p_de date, p_ate date)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_ini timestamptz := p_de::timestamp at time zone 'America/Sao_Paulo';
  v_fim timestamptz := (p_ate + 1)::timestamp at time zone 'America/Sao_Paulo';
  v jsonb;
begin
  perform public.exigir_papel('admin', 'gerente');
  if p_ate < p_de then
    raise exception 'Período inválido.';
  end if;
  with
  vendas as (
    select to_char(v.finalizada_em at time zone 'America/Sao_Paulo', 'YYYY-MM') mes,
           count(*) qtd, sum(v.subtotal) bruto, sum(v.desconto_itens + v.desconto) descontos,
           sum((select coalesce(sum(i.custo_unitario * i.quantidade), 0) from public.venda_itens i where i.venda_id = v.id)) cmv
      from public.vendas v
     where v.tipo in ('venda', 'direta') and v.status = 'finalizada'
       and v.finalizada_em >= v_ini and v.finalizada_em < v_fim
     group by 1
  ),
  os as (
    select to_char(o.saida_em at time zone 'America/Sao_Paulo', 'YYYY-MM') mes,
           count(*) qtd, sum(o.total_pecas) pecas, sum(o.total_mao_obra) mao_obra,
           sum(o.deslocamento + o.guincho + o.outros) outros, sum(o.desconto_itens + o.desconto) descontos,
           sum((select coalesce(sum(p.custo_unitario * p.quantidade), 0) from public.os_pecas p where p.os_id = o.id)) cmv
      from public.ordens_servico o
     where o.status = 'entregue' and o.saida_em >= v_ini and o.saida_em < v_fim
     group by 1
  ),
  com as (
    select to_char(c.data at time zone 'America/Sao_Paulo', 'YYYY-MM') mes, sum(c.comissao) comissoes
      from public.relatorio_comissoes(p_de, p_ate) c
     group by 1
  ),
  meses as (
    select to_char(m, 'YYYY-MM') mes
      from generate_series(date_trunc('month', p_de::timestamp), date_trunc('month', p_ate::timestamp), interval '1 month') m
  ),
  linhas as (
    select m.mes,
           coalesce(v.qtd, 0) qtd_vendas, coalesce(o.qtd, 0) qtd_os,
           coalesce(v.bruto, 0) receita_vendas, coalesce(o.pecas, 0) receita_pecas_os,
           coalesce(o.mao_obra, 0) receita_mao_obra, coalesce(o.outros, 0) receita_outros_os,
           coalesce(v.descontos, 0) + coalesce(o.descontos, 0) descontos,
           round(coalesce(v.cmv, 0) + coalesce(o.cmv, 0), 2) cmv,
           coalesce(c.comissoes, 0) comissoes
      from meses m
      left join vendas v on v.mes = m.mes
      left join os o on o.mes = m.mes
      left join com c on c.mes = m.mes
  )
  select jsonb_build_object(
    'meses', coalesce(jsonb_agg(to_jsonb(l) order by l.mes), '[]'::jsonb),
    'total', jsonb_build_object(
      'qtd_vendas', sum(l.qtd_vendas), 'qtd_os', sum(l.qtd_os),
      'receita_vendas', sum(l.receita_vendas), 'receita_pecas_os', sum(l.receita_pecas_os),
      'receita_mao_obra', sum(l.receita_mao_obra), 'receita_outros_os', sum(l.receita_outros_os),
      'descontos', sum(l.descontos), 'cmv', sum(l.cmv), 'comissoes', sum(l.comissoes)))
    into v
    from linhas l;
  return v;
end;
$$;

revoke execute on function public.relatorio_comissoes(date, date) from public, anon;
revoke execute on function public.relatorio_dre(date, date) from public, anon;
grant execute on function public.relatorio_comissoes(date, date) to authenticated;
grant execute on function public.relatorio_dre(date, date) to authenticated;
