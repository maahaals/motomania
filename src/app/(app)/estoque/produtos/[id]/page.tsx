import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { supabaseServer } from "@/lib/supabase/server";
import { FormProduto } from "@/components/produtos/FormProduto";
import { PainelEstoque, type Movimento } from "@/components/produtos/PainelEstoque";
import type { Produto } from "@/lib/types";

export default async function EditarProduto({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await supabaseServer();
  const { data: produto } = await supabase.from("vw_produtos").select("*").eq("id", Number(id)).maybeSingle<Produto>();
  if (!produto) notFound();

  const [{ data: movs }, { data: codigos }, { data: perfis }] = await Promise.all([
    supabase.from("movimentos_estoque").select("*").eq("produto_id", produto.id).order("created_at", { ascending: false }).limit(100),
    supabase.from("produto_codigos_barras").select("codigo").eq("produto_id", produto.id).order("created_at"),
    supabase.from("perfis").select("id, nome"),
  ]);
  const nomes = Object.fromEntries((perfis ?? []).map((p) => [p.id, p.nome]));
  const movimentos: Movimento[] = (movs ?? []).map((m) => ({ ...m, usuario: nomes[m.usuario_id] ?? "" }));

  return (
    <div className="mx-auto max-w-7xl">
      <Link href="/estoque/produtos" className="mb-2 inline-flex items-center gap-1 text-sm text-zinc-600 hover:text-zinc-900">
        <ArrowLeft size={14} /> Produtos
      </Link>
      <h1 className="mb-4 text-2xl font-bold">{produto.descricao}</h1>
      <div className="grid gap-4 xl:grid-cols-[1fr_420px]">
        <FormProduto key={produto.id + String(produto.codigo_barras)} produto={produto} />
        <PainelEstoque produto={produto} movimentos={movimentos} codigosAdicionais={(codigos ?? []).map((c) => c.codigo)} />
      </div>
    </div>
  );
}
