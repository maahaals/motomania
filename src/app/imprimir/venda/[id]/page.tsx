import { notFound } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { carregarDocumento } from "@/lib/vendasServer";
import { FORMAS, formatarDocumento, TIPOS_VENDA } from "@/lib/vendas";
import { dataHora, dinheiro, quantidade } from "@/lib/utils";
import type { FormaPagamento } from "@/lib/types";
import { ImprimirAuto } from "@/components/ImprimirAuto";

/** Comprovante de venda (não fiscal) — serve para bobina 80 mm e para folha A4. */
export default async function ComprovanteVenda({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const doc = await carregarDocumento(Number(id));
  if (!doc || doc.venda.tipo === "orcamento") notFound();
  const { venda: v, itens, cliente } = doc;
  const sb = await supabaseServer();
  const [{ data: loja }, { data: pags }] = await Promise.all([
    sb.from("configuracoes").select("*").eq("id", 1).single(),
    sb.from("venda_pagamentos").select("forma, valor, parcelas").eq("venda_id", v.id),
  ]);

  return (
    <div style={{ width: "76mm", margin: "0 auto", padding: "4mm 2mm", fontFamily: "'Courier New', monospace", fontSize: "11px", color: "#000" }}>
      <style>{`@page { margin: 4mm; } body { background: #fff; } hr { border: 0; border-top: 1px dashed #000; margin: 6px 0; }`}</style>
      <ImprimirAuto />
      <div style={{ textAlign: "center" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/motomania-logo.svg" alt="" style={{ width: "22mm", height: "22mm", margin: "0 auto" }} />
        <div style={{ fontWeight: 700, fontSize: "13px" }}>{loja?.nome_fantasia}</div>
        {loja?.cnpj && <div>CNPJ {formatarDocumento(loja.cnpj)}</div>}
        {loja?.endereco && <div>{loja.endereco}{loja.numero ? `, ${loja.numero}` : ""} {loja.bairro ? `- ${loja.bairro}` : ""}</div>}
        {loja?.cidade && <div>{loja.cidade}/{loja.uf}</div>}
        {(loja?.whatsapp || loja?.telefone) && <div>{loja?.whatsapp || loja?.telefone}</div>}
      </div>
      <hr />
      <div style={{ textAlign: "center", fontWeight: 700 }}>COMPROVANTE DE {TIPOS_VENDA[v.tipo].toUpperCase()} Nº {v.numero}</div>
      <div style={{ textAlign: "center" }}>NÃO É DOCUMENTO FISCAL</div>
      {v.status === "cancelada" && <div style={{ textAlign: "center", fontWeight: 700 }}>*** VENDA CANCELADA ***</div>}
      <div>{dataHora(v.finalizada_em ?? v.created_at)}</div>
      {cliente && <div>Cliente: {cliente.nome}{cliente.cpf_cnpj ? ` - ${formatarDocumento(cliente.cpf_cnpj)}` : ""}</div>}
      <hr />
      {itens.map((i) => (
        <div key={i.id} style={{ marginBottom: "3px" }}>
          <div>{i.descricao}</div>
          <div style={{ display: "flex", justifyContent: "space-between" }}>
            <span>{quantidade(i.quantidade)} {i.unidade} x {dinheiro(i.preco_unitario)}{Number(i.desconto) ? ` -${dinheiro(i.desconto)}` : ""}</span>
            <span>{dinheiro(i.total)}</span>
          </div>
        </div>
      ))}
      <hr />
      <Linha a="Subtotal" b={dinheiro(v.subtotal)} />
      {Number(v.desconto_itens) + Number(v.desconto) > 0 && <Linha a="Descontos" b={`-${dinheiro(Number(v.desconto_itens) + Number(v.desconto))}`} />}
      <Linha a="TOTAL" b={dinheiro(v.total)} forte />
      <hr />
      {(pags ?? []).map((p, k) => (
        <Linha key={k} a={`${FORMAS[p.forma as FormaPagamento]}${p.parcelas > 1 ? ` ${p.parcelas}x` : ""}`} b={dinheiro(p.valor)} />
      ))}
      <hr />
      <div style={{ textAlign: "center" }}>Obrigado pela preferência!</div>
    </div>
  );
}

function Linha({ a, b, forte }: { a: string; b: string; forte?: boolean }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", fontWeight: forte ? 700 : 400, fontSize: forte ? "13px" : undefined }}>
      <span>{a}</span><span>{b}</span>
    </div>
  );
}
