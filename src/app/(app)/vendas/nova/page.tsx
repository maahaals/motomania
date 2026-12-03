import { notFound } from "next/navigation";
import { EditorVenda } from "@/components/vendas/EditorVenda";
import { carregarDocumento } from "@/lib/vendasServer";

export const metadata = { title: "Nova Venda" };

export default async function Page({ searchParams }: { searchParams: Promise<{ orcamento?: string }> }) {
  const { orcamento } = await searchParams;
  if (orcamento) {
    const origem = await carregarDocumento(Number(orcamento));
    if (!origem || origem.venda.tipo !== "orcamento") notFound();
    return <EditorVenda key={"orc-" + orcamento} modo="venda" origem={origem} />;
  }
  return <EditorVenda key="venda" modo="venda" />;
}
