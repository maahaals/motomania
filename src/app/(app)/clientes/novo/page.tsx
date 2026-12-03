"use client";
import { useRouter } from "next/navigation";
import { FormCliente } from "@/components/clientes/FormCliente";
import { Cartao } from "@/components/ui";

export default function NovoCliente() {
  const router = useRouter();
  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="mb-4 text-2xl font-bold">Novo cliente</h1>
      <Cartao><FormCliente aoSalvar={() => router.push("/clientes")} /></Cartao>
    </div>
  );
}
