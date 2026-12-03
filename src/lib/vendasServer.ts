import "server-only";
import { supabaseServer } from "@/lib/supabase/server";
import type { Cliente, Venda, VendaItem } from "@/lib/types";
import type { DocumentoCarregado } from "@/components/vendas/EditorVenda";

export async function carregarDocumento(id: number): Promise<DocumentoCarregado | null> {
  const sb = await supabaseServer();
  const { data: venda } = await sb.from("vendas").select("*").eq("id", id).maybeSingle<Venda>();
  if (!venda) return null;
  const [{ data: itens }, { data: cliente }] = await Promise.all([
    sb.from("venda_itens").select("*").eq("venda_id", id).order("ordem"),
    venda.cliente_id ? sb.from("clientes").select("*").eq("id", venda.cliente_id).maybeSingle<Cliente>() : Promise.resolve({ data: null }),
  ]);
  return { venda, itens: (itens ?? []) as VendaItem[], cliente: (cliente as Cliente | null) ?? null };
}
