"use client";
import Link from "next/link";
import { useState } from "react";
import { Barcode, MapPin, Package, Pencil } from "lucide-react";
import { PesquisaProdutos } from "@/components/produtos/PesquisaProdutos";
import type { Produto } from "@/lib/types";
import { cn, dinheiro, quantidade } from "@/lib/utils";
import { adicionarNaFila } from "@/lib/filaEtiquetas";
import { Botao } from "@/components/ui";

export default function ConsultaPreco() {
  const [produto, setProduto] = useState<Produto | null>(null);

  return (
    <div className="mx-auto flex max-w-[1600px] flex-col gap-4">
      <h1 className="text-2xl font-bold">Consulta de Preço</h1>

      {produto && (
        <div className="grid gap-4 rounded-xl border-2 border-chama-400 bg-white p-5 shadow md:grid-cols-[1fr_auto_auto_auto]">
          <div>
            <div className="text-xl font-bold leading-tight">{produto.descricao}</div>
            <div className="mt-1 flex flex-wrap gap-x-4 text-sm text-zinc-600">
              <span className="font-mono">{produto.codigo_barras}</span>
              {produto.numero_fabricante && <span>Fab.: {produto.numero_fabricante}</span>}
              {produto.numero_original && <span>Orig.: {produto.numero_original}</span>}
              {produto.marca && <span>{produto.marca}</span>}
            </div>
            {produto.aplicacao && <div className="mt-1 text-sm text-zinc-500">Utilização: {produto.aplicacao}</div>}
            <div className="mt-3 flex gap-2">
              <Link href={`/estoque/produtos/${produto.id}`}>
                <Botao variante="secundario" tamanho="sm"><Pencil size={14} /> Abrir cadastro</Botao>
              </Link>
              <Botao variante="secundario" tamanho="sm" onClick={() => adicionarNaFila(produto.id)}>
                <Barcode size={14} /> Etiqueta
              </Botao>
            </div>
          </div>
          <Destaque rotulo="Preço" valor={dinheiro(produto.preco_venda)} className="text-sangue-700" />
          <Destaque rotulo="Localização" valor={produto.localizacao || "—"} icone={<MapPin size={16} />} />
          <Destaque
            rotulo="Disponível"
            valor={`${quantidade(produto.estoque_disponivel)} ${produto.unidade}`}
            icone={<Package size={16} />}
            className={Number(produto.estoque_disponivel) > 0 ? "text-emerald-700" : "text-red-600"}
            extra={Number(produto.estoque_reservado) > 0 ? `${quantidade(produto.estoque_reservado)} reservado(s) em O.S.` : undefined}
          />
        </div>
      )}

      <PesquisaProdutos
        aoEscolher={setProduto}
        aoResultado={(lista, termo) => {
          if (lista.length === 1 || (lista[0] && lista[0].codigo_barras === termo.trim())) setProduto(lista[0]);
        }}
      />
    </div>
  );
}

function Destaque({ rotulo, valor, icone, className, extra }: { rotulo: string; valor: string; icone?: React.ReactNode; className?: string; extra?: string }) {
  return (
    <div className="flex min-w-40 flex-col justify-center rounded-lg bg-zinc-50 px-5 py-3 text-center">
      <div className="flex items-center justify-center gap-1 text-xs font-medium uppercase text-zinc-500">
        {icone} {rotulo}
      </div>
      <div className={cn("text-3xl font-extrabold tabular-nums", className)}>{valor}</div>
      {extra && <div className="text-xs text-amber-700">{extra}</div>}
    </div>
  );
}
