import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { supabaseServer } from "@/lib/supabase/server";
import type { Cliente, Venda } from "@/lib/types";
import { Cartao, Selo } from "@/components/ui";
import { STATUS, TIPOS_VENDA } from "@/lib/vendas";
import { dataHora, dinheiro } from "@/lib/utils";
import { EditarCliente } from "./EditarCliente";

export default async function ClientePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sb = await supabaseServer();
  const { data: cliente } = await sb.from("clientes").select("*").eq("id", Number(id)).maybeSingle<Cliente>();
  if (!cliente) notFound();
  const { data: vendas } = await sb
    .from("vendas")
    .select("id, tipo, numero, status, total, created_at")
    .eq("cliente_id", cliente.id)
    .order("created_at", { ascending: false })
    .limit(50);

  return (
    <div className="mx-auto max-w-5xl">
      <Link href="/clientes" className="mb-2 inline-flex items-center gap-1 text-sm text-zinc-600 hover:text-zinc-900"><ArrowLeft size={14} /> Clientes</Link>
      <h1 className="mb-4 text-2xl font-bold">{cliente.nome}</h1>
      <div className="flex flex-col gap-4">
        <Cartao><EditarCliente cliente={cliente} /></Cartao>
        <Cartao titulo="Histórico de compras e orçamentos">
          <table className="tabela">
            <thead><tr><th>Data</th><th>Documento</th><th>Situação</th><th className="num">Total</th></tr></thead>
            <tbody>
              {((vendas ?? []) as Venda[]).map((v) => (
                <tr key={v.id}>
                  <td>{dataHora(v.created_at)}</td>
                  <td>
                    <Link className="hover:underline" href={v.tipo === "orcamento" ? `/vendas/orcamentos/${v.id}` : `/vendas/${v.id}`}>
                      {TIPOS_VENDA[v.tipo]} nº {v.numero}
                    </Link>
                  </td>
                  <td><Selo cor={STATUS[v.status].cor}>{STATUS[v.status].rotulo}</Selo></td>
                  <td className="num">{dinheiro(v.total)}</td>
                </tr>
              ))}
              {!vendas?.length && <tr><td colSpan={4} className="py-4 text-center text-zinc-500">Nenhum registro.</td></tr>}
            </tbody>
          </table>
        </Cartao>
      </div>
    </div>
  );
}
