import { FormProduto } from "@/components/produtos/FormProduto";

export const metadata = { title: "Novo produto" };

export default function NovoProduto() {
  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="mb-4 text-2xl font-bold">Novo produto</h1>
      <FormProduto />
    </div>
  );
}
