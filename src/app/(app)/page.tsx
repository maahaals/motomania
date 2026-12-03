import Link from "next/link";
import { BarChart3, Boxes, Search, ShoppingCart, Tags, Wrench, Receipt, AlertTriangle } from "lucide-react";
import { supabaseServer } from "@/lib/supabase/server";

const MODULOS = [
  { href: "/estoque/consulta", titulo: "Consulta de Preço", desc: "Bipe ou digite para ver preço, local e saldo", icone: Search, tecla: "F2" },
  { href: "/vendas/direta", titulo: "Venda Direta", desc: "Venda rápida de balcão, sem cliente", icone: Receipt, tecla: "F3" },
  { href: "/vendas/nova", titulo: "Vendas e Orçamentos", desc: "Venda com cliente, orçamento, PDF e WhatsApp", icone: ShoppingCart, tecla: "F4" },
  { href: "/os", titulo: "Ordem de Serviço", desc: "Oficina: entrada, serviços, peças, laudo", icone: Wrench, tecla: "F6" },
  { href: "/estoque/produtos", titulo: "Estoque / Notas de Entrada", desc: "Produtos, etiquetas e conciliação de notas", icone: Boxes },
  { href: "/fiscal", titulo: "Fiscal", desc: "NF-e / NFC-e de peças e NFS-e de serviços", icone: Tags },
  { href: "/relatorios/dre", titulo: "Relatórios", desc: "DRE, O.S. e comissões", icone: BarChart3 },
];

export default async function Inicio() {
  const supabase = await supabaseServer();
  const { count: totalProdutos } = await supabase.from("produtos").select("id", { count: "exact", head: true }).eq("ativo", true);
  const { data: baixo } = await supabase
    .from("vw_produtos")
    .select("id, descricao, estoque_disponivel, estoque_minimo, localizacao")
    .eq("ativo", true)
    .gt("estoque_minimo", 0)
    .order("descricao")
    .limit(500);
  const abaixoMinimo = (baixo ?? []).filter((p) => Number(p.estoque_disponivel) <= Number(p.estoque_minimo));

  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="mb-1 text-2xl font-bold">Início</h1>
      <p className="mb-6 text-sm text-zinc-600">{totalProdutos ?? 0} produtos ativos no estoque.</p>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {MODULOS.map((m) => (
          <Link
            key={m.href}
            href={m.href}
            className="group flex items-start gap-4 rounded-lg border border-zinc-200 bg-white p-4 shadow-sm transition hover:border-chama-400 hover:shadow"
          >
            <div className="rounded-md bg-sangue-700 p-3 text-ouro-400 group-hover:bg-chama-600 group-hover:text-white">
              <m.icone size={22} />
            </div>
            <div className="flex-1">
              <div className="flex items-center justify-between font-semibold">
                {m.titulo}
                {m.tecla && <span className="rounded border px-1.5 font-mono text-[11px] text-zinc-500">{m.tecla}</span>}
              </div>
              <div className="text-sm text-zinc-600">{m.desc}</div>
            </div>
          </Link>
        ))}
      </div>

      {abaixoMinimo.length > 0 && (
        <section className="mt-8 rounded-lg border border-amber-200 bg-amber-50 p-4">
          <h2 className="mb-2 flex items-center gap-2 font-semibold text-amber-900">
            <AlertTriangle size={18} /> {abaixoMinimo.length} produto(s) no estoque mínimo ou abaixo
          </h2>
          <ul className="grid gap-1 text-sm sm:grid-cols-2">
            {abaixoMinimo.slice(0, 20).map((p) => (
              <li key={p.id}>
                <Link href={`/estoque/produtos/${p.id}`} className="hover:underline">
                  {p.descricao}
                </Link>{" "}
                <span className="text-amber-800">
                  ({Number(p.estoque_disponivel)} / mín. {Number(p.estoque_minimo)})
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
