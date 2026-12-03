import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { buscarOrcamentoPublico } from "@/lib/orcamentoPublico";
import { formatarDocumento, formatarTelefone, linkWhatsApp } from "@/lib/vendas";
import { dinheiro, quantidade } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Orçamento", robots: { index: false, follow: false } };

const data = (v: string | null) =>
  v ? new Date(v.length === 10 ? v + "T12:00:00" : v).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "";

export default async function OrcamentoPublicoPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const d = await buscarOrcamentoPublico(token);
  if (!d) notFound();
  const { loja, orcamento: o, itens } = d;
  const vencido = o.validade && o.validade < new Date().toISOString().slice(0, 10) && !["convertido", "aprovado"].includes(o.status);
  const descontos = Number(o.desconto_itens) + Number(o.desconto);
  const zap = loja.whatsapp || loja.telefone;
  const end = [loja.endereco && `${loja.endereco}${loja.numero ? `, ${loja.numero}` : ""}`, loja.bairro, loja.cidade && `${loja.cidade}/${loja.uf ?? ""}`]
    .filter(Boolean).join(" - ");

  return (
    <main className="min-h-screen bg-zinc-100 py-6 px-3">
      <div className="mx-auto max-w-3xl rounded-xl bg-white shadow-sm overflow-hidden">
        <header className="flex items-center gap-4 bg-carvao-900 text-white p-5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/motomania-logo.svg" alt="" className="h-16 w-16 shrink-0" />
          <div className="flex-1 min-w-0">
            <h1 className="text-xl font-bold">{loja.nome_fantasia}</h1>
            {end && <p className="text-sm text-zinc-300">{end}</p>}
          </div>
          <div className="text-right">
            <p className="text-xs uppercase tracking-wide text-zinc-400">Orçamento</p>
            <p className="text-2xl font-bold text-ouro-400">Nº {o.numero}</p>
          </div>
        </header>

        <section className="grid gap-3 border-b p-5 sm:grid-cols-3 text-sm">
          <div className="sm:col-span-1">
            <p className="text-xs uppercase text-zinc-500">Cliente</p>
            <p className="font-semibold">{o.cliente || "Consumidor"}</p>
            {o.cliente_documento && <p className="text-zinc-500">{formatarDocumento(o.cliente_documento)}</p>}
            {o.cliente_telefone && <p className="text-zinc-500">{formatarTelefone(o.cliente_telefone)}</p>}
          </div>
          <div>
            <p className="text-xs uppercase text-zinc-500">Emissão</p>
            <p className="font-semibold">{data(o.data)}</p>
          </div>
          <div>
            <p className="text-xs uppercase text-zinc-500">Validade</p>
            <p className={vencido ? "font-semibold text-sangue-700" : "font-semibold"}>
              {o.validade ? data(o.validade) : "-"} {vencido && "(vencido)"}
            </p>
          </div>
        </section>

        <section className="p-5">
          <ul className="divide-y">
            {itens.map((i, k) => (
              <li key={k} className="flex items-start justify-between gap-4 py-3">
                <div className="min-w-0">
                  <p className="font-medium">{i.descricao}</p>
                  <p className="text-xs text-zinc-500">
                    {quantidade(i.quantidade)} {i.unidade} × {dinheiro(i.preco_unitario)}
                    {Number(i.desconto) > 0 && ` − ${dinheiro(i.desconto)} desc.`}
                    {i.numero_fabricante && ` · Ref. ${i.numero_fabricante}`}
                  </p>
                </div>
                <p className="font-semibold whitespace-nowrap">{dinheiro(i.total)}</p>
              </li>
            ))}
          </ul>

          <div className="mt-4 ml-auto max-w-xs space-y-1 text-sm">
            <div className="flex justify-between"><span>Subtotal</span><span>{dinheiro(o.subtotal)}</span></div>
            {descontos > 0 && <div className="flex justify-between text-green-700"><span>Descontos</span><span>− {dinheiro(descontos)}</span></div>}
            <div className="flex justify-between rounded-lg bg-carvao-900 px-3 py-2 text-lg font-bold text-ouro-400">
              <span>Total</span><span>{dinheiro(o.total)}</span>
            </div>
          </div>

          {o.observacoes && (
            <div className="mt-5 rounded-lg bg-zinc-50 p-3 text-sm whitespace-pre-line">
              <p className="mb-1 text-xs uppercase text-zinc-500">Observações</p>
              {o.observacoes}
            </div>
          )}
        </section>

        <footer className="flex flex-wrap gap-2 border-t bg-zinc-50 p-5">
          <a href={`/api/orcamentos/${token}/pdf?baixar`} className="rounded-lg bg-chama-600 px-4 py-2 font-semibold text-white hover:opacity-90">
            Baixar PDF
          </a>
          {zap && (
            <a
              href={linkWhatsApp(zap, `Olá! Sobre o orçamento nº ${o.numero}:`)}
              target="_blank" rel="noopener noreferrer"
              className="rounded-lg bg-green-600 px-4 py-2 font-semibold text-white hover:opacity-90"
            >
              Falar com a loja no WhatsApp
            </a>
          )}
          <p className="w-full text-xs text-zinc-500 mt-2">
            Orçamento sujeito à disponibilidade de estoque na data da aprovação.
          </p>
        </footer>
      </div>
    </main>
  );
}
