"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Search } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Cliente } from "@/lib/types";
import { formatarDocumento, formatarTelefone } from "@/lib/vendas";
import { Botao, Entrada } from "@/components/ui";

export default function Clientes() {
  const router = useRouter();
  const [termo, setTermo] = useState("");
  const [lista, setLista] = useState<Cliente[]>([]);

  useEffect(() => {
    const t = setTimeout(async () => {
      const { data } = await supabaseBrowser().rpc("pesquisar_clientes", { p_termo: termo, p_limite: 200 });
      setLista((data ?? []) as Cliente[]);
    }, 200);
    return () => clearTimeout(t);
  }, [termo]);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Clientes</h1>
        <Link href="/clientes/novo"><Botao><Plus size={16} /> Novo cliente</Botao></Link>
      </div>
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" size={18} />
        <Entrada autoFocus value={termo} onChange={(e) => setTermo(e.target.value)} placeholder="Nome, CPF/CNPJ ou telefone" className="h-12 pl-10" />
      </div>
      <div className="overflow-auto rounded-lg border border-zinc-200 bg-white">
        <table className="tabela">
          <thead><tr><th>Nome</th><th>CPF / CNPJ</th><th>Celular</th><th>Telefone</th><th>Cidade</th></tr></thead>
          <tbody>
            {lista.map((c) => (
              <tr key={c.id} className="cursor-pointer" onClick={() => router.push(`/clientes/${c.id}`)}>
                <td className="font-medium">{c.nome}</td>
                <td>{formatarDocumento(c.cpf_cnpj)}</td>
                <td>{formatarTelefone(c.celular)}</td>
                <td>{formatarTelefone(c.telefone)}</td>
                <td>{c.cidade}{c.uf ? `/${c.uf}` : ""}</td>
              </tr>
            ))}
            {lista.length === 0 && <tr><td colSpan={5} className="py-6 text-center text-zinc-500">Nenhum cliente.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
