import { EditorVenda } from "@/components/vendas/EditorVenda";

export const metadata = { title: "Novo Orçamento" };

export default function NovoOrcamento() {
  return <EditorVenda key="novo-orcamento" modo="orcamento" />;
}
