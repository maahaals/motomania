"use client";
import { useEffect, useState } from "react";
import { Pencil } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { Aviso, Botao, Cartao, Entrada, Selo } from "@/components/ui";
import { mensagemErro } from "@/lib/utils";

interface Item { id: number; nome: string; ativo: boolean }

function Lista({ tabela, titulo }: { tabela: "grupos" | "marcas"; titulo: string }) {
  const [itens, setItens] = useState<Item[]>([]);
  const [novo, setNovo] = useState("");
  const [erro, setErro] = useState("");
  const [filtro, setFiltro] = useState("");

  const carregar = () =>
    supabaseBrowser().from(tabela).select("id, nome, ativo").order("nome").then(({ data }) => setItens(data ?? []));
  useEffect(() => {
    carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function adicionar(e: React.FormEvent) {
    e.preventDefault();
    if (!novo.trim()) return;
    setErro("");
    const { error } = await supabaseBrowser().from(tabela).insert({ nome: novo.trim() });
    if (error) return setErro(mensagemErro(error));
    setNovo("");
    carregar();
  }
  async function renomear(i: Item) {
    const nome = prompt("Novo nome:", i.nome);
    if (!nome?.trim() || nome === i.nome) return;
    const { error } = await supabaseBrowser().from(tabela).update({ nome: nome.trim() }).eq("id", i.id);
    if (error) return setErro(mensagemErro(error));
    carregar();
  }
  async function alternar(i: Item) {
    const { error } = await supabaseBrowser().from(tabela).update({ ativo: !i.ativo }).eq("id", i.id);
    if (error) return setErro(mensagemErro(error));
    carregar();
  }

  const visiveis = itens.filter((i) => i.nome.toLowerCase().includes(filtro.toLowerCase()));
  return (
    <Cartao titulo={`${titulo} (${itens.length})`}>
      <form onSubmit={adicionar} className="mb-3 flex gap-2">
        <Entrada value={novo} onChange={(e) => setNovo(e.target.value)} placeholder={`Novo(a) ${titulo.toLowerCase().replace(/s$/, "")}`} />
        <Botao type="submit">Adicionar</Botao>
      </form>
      <Entrada value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder="Filtrar..." className="mb-2 h-8" />
      <Aviso>{erro}</Aviso>
      <ul className="max-h-[60vh] divide-y overflow-auto text-sm">
        {visiveis.map((i) => (
          <li key={i.id} className="flex items-center gap-2 py-1.5">
            <span className={i.ativo ? "flex-1" : "flex-1 text-zinc-400 line-through"}>{i.nome}</span>
            {!i.ativo && <Selo>inativo</Selo>}
            <button onClick={() => renomear(i)} className="text-zinc-400 hover:text-zinc-800" title="Renomear"><Pencil size={14} /></button>
            <button onClick={() => alternar(i)} className="text-xs text-zinc-500 hover:underline">{i.ativo ? "desativar" : "ativar"}</button>
          </li>
        ))}
      </ul>
    </Cartao>
  );
}

export default function Cadastros() {
  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="mb-4 text-2xl font-bold">Grupos e Marcas</h1>
      <div className="grid gap-4 md:grid-cols-2">
        <Lista tabela="grupos" titulo="Grupos" />
        <Lista tabela="marcas" titulo="Marcas" />
      </div>
    </div>
  );
}
