"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Barcode, Plus } from "lucide-react";
import { PesquisaProdutos } from "@/components/produtos/PesquisaProdutos";
import { Botao } from "@/components/ui";
import { adicionarNaFila, useFilaEtiquetas } from "@/lib/filaEtiquetas";

export default function Produtos() {
  const router = useRouter();
  const fila = useFilaEtiquetas();
  const naFila = new Set(fila.map((f) => f.id));
  return (
    <div className="mx-auto flex max-w-[1600px] flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">Produtos</h1>
        <div className="flex gap-2">
          <Link href="/estoque/etiquetas">
            <Botao variante="secundario">
              <Barcode size={16} /> Etiquetas ({fila.reduce((s, f) => s + f.qtd, 0)})
            </Botao>
          </Link>
          <Link href="/estoque/produtos/novo">
            <Botao>
              <Plus size={16} /> Novo produto
            </Botao>
          </Link>
        </div>
      </div>
      <PesquisaProdutos
        mostrarCusto
        aoEscolher={(p) => router.push(`/estoque/produtos/${p.id}`)}
        colunaExtra={{
          titulo: "Etiq.",
          render: (p) => (
            <button
              title="Adicionar à fila de etiquetas"
              onClick={() => adicionarNaFila(p.id)}
              className={naFila.has(p.id) ? "text-chama-600" : "text-zinc-400 hover:text-zinc-700"}
            >
              <Barcode size={16} />
            </button>
          ),
        }}
      />
    </div>
  );
}
