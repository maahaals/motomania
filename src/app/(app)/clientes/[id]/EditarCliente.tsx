"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { FormCliente } from "@/components/clientes/FormCliente";
import type { Cliente } from "@/lib/types";
import { Aviso } from "@/components/ui";

export function EditarCliente({ cliente }: { cliente: Cliente }) {
  const router = useRouter();
  const [ok, setOk] = useState("");
  return (
    <div className="flex flex-col gap-2">
      <FormCliente cliente={cliente} aoSalvar={() => { setOk("Cliente salvo."); router.refresh(); }} />
      <Aviso tipo="ok">{ok}</Aviso>
    </div>
  );
}
