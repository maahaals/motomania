import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { supabaseServer } from "@/lib/supabase/server";
import { carregarDocumento } from "@/lib/vendasServer";
import { FORMAS, formatarDocumento, formatarTelefone, STATUS, TIPOS_VENDA } from "@/lib/vendas";
import { dataHora, dinheiro, quantidade } from "@/lib/utils";
import { Cartao, Selo } from "@/components/ui";
import type { FormaPagamento } from "@/lib/types";
import { AcoesVenda } from "./AcoesVenda";
import { NotasFiscais } from "@/components/fiscal/NotasFiscais";

export default async function DetalheVenda({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const doc = await carregarDocumento(Number(id));
  if (!doc) notFound();
  const { venda: v, itens, cliente } = doc;
  if (v.tipo === "orcamento") redirect(`/vendas/orcamentos/${id}`);
  const sb = await supabaseServer();
  const [{ data: pags }, { data: perfis }, { data: orc }] = await Promise.all([
    sb.from("venda_pagamentos").select("forma, valor, parcelas").eq("venda_id", v.id),
    sb.from("perfis").select("id, nome"),
    v.orcamento_id ? sb.from("vendas").select("id, numero").eq("id", v.orcamento_id).single() : Promise.resolve({ data: null }),
  ]);
  const nome = (uid: string | null) => (perfis ?? []).find((p) => p.id === uid)?.nome ?? "";

  return (
    <div className="mx-auto max-w-5xl">
      <Link href="/vendas" className="mb-2 inline-flex items-center gap-1 text-sm text-zinc-600 hover:text-zinc-900"><ArrowLeft size={14} /> Histórico de vendas</Link>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">{TIPOS_VENDA[v.tipo]} nº {v.numero}</h1>
        <Selo cor={STATUS[v.status].cor}>{STATUS[v.status].rotulo}</Selo>
        {v.nota_solicitada && <Selo cor="azul">Nota fiscal solicitada</Selo>}
      </div>
      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="flex flex-col gap-4">
          <Cartao titulo="Itens">
            <table className="tabela">
              <thead><tr><th>Descrição</th><th className="num">Qtd.</th><th className="num">Unit.</th><th className="num">Desc.</th><th className="num">Total</th></tr></thead>
              <tbody>
                {itens.map((i) => (
                  <tr key={i.id}>
                    <td><div>{i.descricao}</div><div className="font-mono text-[11px] text-zinc-500">{i.codigo_barras}</div></td>
                    <td className="num">{quantidade(i.quantidade)} {i.unidade}</td>
                    <td className="num">{dinheiro(i.preco_unitario)}</td>
                    <td className="num">{Number(i.desconto) ? dinheiro(i.desconto) : ""}</td>
                    <td className="num font-semibold">{dinheiro(i.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Cartao>
          {v.observacoes && <Cartao titulo="Observações"><p className="whitespace-pre-wrap text-sm">{v.observacoes}</p></Cartao>}
          {v.status === "cancelada" && (
            <Cartao titulo="Cancelamento">
              <p className="text-sm">{dataHora(v.cancelada_em)}: {v.motivo_cancelamento}</p>
              <p className="text-xs text-zinc-500">Os itens voltaram ao estoque.</p>
            </Cartao>
          )}
        </div>
        <div className="flex flex-col gap-4">
          <Cartao titulo="Resumo">
            <dl className="flex flex-col gap-1 text-sm">
              <div className="flex justify-between"><dt>Data</dt><dd>{dataHora(v.finalizada_em ?? v.created_at)}</dd></div>
              <div className="flex justify-between"><dt>Vendedor</dt><dd>{nome(v.vendedor_id)}</dd></div>
              {orc && <div className="flex justify-between"><dt>Orçamento</dt><dd><Link className="underline" href={`/vendas/orcamentos/${orc.id}`}>nº {orc.numero}</Link></dd></div>}
              <div className="flex justify-between"><dt>Subtotal</dt><dd>{dinheiro(v.subtotal)}</dd></div>
              {Number(v.desconto_itens) + Number(v.desconto) > 0 && (
                <div className="flex justify-between text-red-700"><dt>Descontos</dt><dd>− {dinheiro(Number(v.desconto_itens) + Number(v.desconto))}</dd></div>
              )}
              <div className="flex justify-between text-lg font-bold"><dt>Total</dt><dd>{dinheiro(v.total)}</dd></div>
            </dl>
            <div className="mt-3 border-t pt-3 text-sm">
              <div className="mb-1 text-xs font-medium uppercase text-zinc-500">Pagamento</div>
              {(pags ?? []).map((p, i) => (
                <div key={i} className="flex justify-between">
                  <span>{FORMAS[p.forma as FormaPagamento]}{p.parcelas > 1 ? ` (${p.parcelas}x)` : ""}</span><span>{dinheiro(p.valor)}</span>
                </div>
              ))}
            </div>
          </Cartao>
          <Cartao titulo="Cliente">
            {cliente ? (
              <div className="text-sm">
                <Link href={`/clientes/${cliente.id}`} className="font-semibold hover:underline">{cliente.nome}</Link>
                <div className="text-zinc-600">{formatarDocumento(cliente.cpf_cnpj)}</div>
                <div className="text-zinc-600">{formatarTelefone(cliente.celular || cliente.telefone)}</div>
              </div>
            ) : <p className="text-sm text-zinc-500">Consumidor não identificado (venda direta).</p>}
          </Cartao>
          <AcoesVenda id={v.id} numero={v.numero} cancelavel={v.status === "finalizada"} />
          {(v.status === "finalizada" || v.status === "cancelada") && (
            <NotasFiscais origemTipo="venda" origemId={v.id} liberado={v.status === "finalizada"} temProdutos={itens.length > 0} temServicos={false}
              motivoBloqueio="Venda cancelada: não é possível emitir nota." />
          )}
        </div>
      </div>
    </div>
  );
}
