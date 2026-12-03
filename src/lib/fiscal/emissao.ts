import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  montarNotaProdutos, montarNotaServicos, type ClienteFiscal, type LojaFiscal, type OrigemFiscal, type Resultado,
} from "./payloads";
import type { RespostaDocumento, Rota, TipoDocumento } from "./provedor";

const n = (v: unknown) => Number(v ?? 0) || 0;
const CLIENTE = "nome, tipo_pessoa, cpf_cnpj, rg_ie, email, telefone, celular, cep, endereco, numero, complemento, bairro, cidade, uf, codigo_municipio_ibge";
const FISCAL_PRODUTO = "produtos(ncm, cest, cfop, origem, cst_csosn)";

type Linha = Record<string, unknown> & { produtos?: Record<string, unknown> | null };

function item(l: Linha) {
  const p = l.produtos ?? {};
  return {
    produto_id: l.produto_id == null ? null : n(l.produto_id),
    descricao: String(l.descricao ?? ""),
    codigo_barras: (l.codigo_barras as string) ?? null,
    numero_fabricante: (l.numero_fabricante as string) ?? null,
    unidade: (l.unidade as string) ?? null,
    quantidade: n(l.quantidade),
    preco_unitario: n(l.preco_unitario),
    desconto: n(l.desconto),
    ncm: (p.ncm as string) ?? null,
    cest: (p.cest as string) ?? null,
    cfop: (p.cfop as string) ?? null,
    origem: (p.origem as string) ?? null,
    cst_csosn: (p.cst_csosn as string) ?? null,
  };
}

export async function carregarLoja(sb: SupabaseClient): Promise<LojaFiscal> {
  const { data, error } = await sb
    .from("configuracoes")
    .select("razao_social, nome_fantasia, cnpj, inscricao_estadual, inscricao_municipal, uf, cidade, codigo_municipio_ibge, fiscal")
    .eq("id", 1)
    .single();
  if (error) throw error;
  return data as LojaFiscal;
}

export async function carregarOrigem(sb: SupabaseClient, tipo: "venda" | "os", id: number): Promise<OrigemFiscal> {
  if (tipo === "venda") {
    const { data: v, error } = await sb
      .from("vendas")
      .select(`id, numero, tipo, status, desconto, cliente:clientes(${CLIENTE}),
               itens:venda_itens(produto_id, descricao, codigo_barras, numero_fabricante, unidade, quantidade, preco_unitario, desconto, ordem, ${FISCAL_PRODUTO}),
               pagamentos:venda_pagamentos(forma, valor)`)
      .eq("id", id)
      .single();
    if (error || !v) throw new Error("Venda não encontrada.");
    const itens = ((v.itens ?? []) as unknown as Linha[]).sort((a, b) => n(a.ordem) - n(b.ordem));
    return {
      tipo, id, numero: v.numero as number,
      cliente: (v.cliente as unknown as ClienteFiscal) ?? null,
      itens: itens.map(item),
      servicos: [],
      extras: { deslocamento: 0, guincho: 0, outros: 0 },
      desconto_geral: n(v.desconto),
      pagamentos: ((v.pagamentos ?? []) as { forma: string; valor: unknown }[]).map((p) => ({ forma: p.forma, valor: n(p.valor) })),
    };
  }
  const { data: o, error } = await sb
    .from("ordens_servico")
    .select(`id, numero, status, desconto, deslocamento, guincho, outros, veiculo_modelo, veiculo_placa, cliente:clientes(${CLIENTE}),
             pecas:os_pecas(produto_id, descricao, codigo_barras, numero_fabricante, unidade, quantidade, preco_unitario, desconto, ordem, ${FISCAL_PRODUTO}),
             servicos:os_servicos(descricao, quantidade, valor_unitario, desconto, ordem),
             pagamentos:os_pagamentos(forma, valor)`)
    .eq("id", id)
    .single();
  if (error || !o) throw new Error("O.S. não encontrada.");
  const pecas = ((o.pecas ?? []) as unknown as Linha[]).sort((a, b) => n(a.ordem) - n(b.ordem));
  const servicos = ((o.servicos ?? []) as Linha[]).sort((a, b) => n(a.ordem) - n(b.ordem));
  return {
    tipo, id, numero: o.numero as number,
    cliente: (o.cliente as unknown as ClienteFiscal) ?? null,
    itens: pecas.map(item),
    servicos: servicos.map((s) => ({ descricao: String(s.descricao), quantidade: n(s.quantidade), valor_unitario: n(s.valor_unitario), desconto: n(s.desconto) })),
    extras: { deslocamento: n(o.deslocamento), guincho: n(o.guincho), outros: n(o.outros) },
    desconto_geral: n(o.desconto),
    pagamentos: ((o.pagamentos ?? []) as { forma: string; valor: unknown }[]).map((p) => ({ forma: p.forma, valor: n(p.valor) })),
    veiculo: [o.veiculo_modelo, o.veiculo_placa].filter(Boolean).join(" - ") || null,
  };
}

export function montar(origem: OrigemFiscal, loja: LojaFiscal, tipo: TipoDocumento, numeroDps: number | null = null): Resultado & { rota: Rota } {
  if (tipo === "nfse") return montarNotaServicos(origem, loja, numeroDps);
  return { ...montarNotaProdutos(origem, loja, tipo), rota: tipo };
}

export function lerPedido(corpo: unknown) {
  const b = (corpo ?? {}) as { origem_tipo?: string; origem_id?: unknown; tipo?: string };
  const origem_tipo = b.origem_tipo === "venda" || b.origem_tipo === "os" ? b.origem_tipo : null;
  const tipo = b.tipo === "nfe" || b.tipo === "nfce" || b.tipo === "nfse" ? b.tipo : null;
  const origem_id = Number(b.origem_id);
  if (!origem_tipo || !tipo || !Number.isInteger(origem_id) || origem_id <= 0) throw new Error("Pedido inválido.");
  return { origem_tipo, origem_id, tipo } as const;
}

export function dadosResposta(r: RespostaDocumento) {
  return {
    status: r.status, numero: r.numero ?? null, serie: r.serie ?? null, chave: r.chave ?? null, protocolo: r.protocolo ?? null,
    codigo_verificacao: r.codigo_verificacao ?? null, url_danfe: r.url_danfe ?? null, url_xml: r.url_xml ?? null,
    mensagem: r.mensagem ?? null, resposta: r.bruto ?? null,
  };
}
