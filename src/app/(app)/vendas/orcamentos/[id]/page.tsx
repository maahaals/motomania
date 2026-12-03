import { notFound, redirect } from "next/navigation";
import { EditorVenda } from "@/components/vendas/EditorVenda";
import { carregarDocumento } from "@/lib/vendasServer";

export default async function Orcamento({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const doc = await carregarDocumento(Number(id));
  if (!doc) notFound();
  if (doc.venda.tipo !== "orcamento") redirect(`/vendas/${id}`);
  return <EditorVenda key={"orc-" + id} modo="orcamento" documento={doc} />;
}
