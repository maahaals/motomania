"use client";
import { useEffect, useRef, useState } from "react";
import { Pencil, Phone, UserPlus, X } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Cliente } from "@/lib/types";
import { formatarDocumento, formatarTelefone } from "@/lib/vendas";
import { cn } from "@/lib/utils";
import { Botao, Entrada, Modal } from "@/components/ui";
import { FormCliente } from "./FormCliente";

/** Escolha de cliente: busca por nome, CPF/CNPJ ou telefone + cadastro rápido. */
export function SeletorCliente({ cliente, aoMudar, obrigatorio }: { cliente: Cliente | null; aoMudar: (c: Cliente | null) => void; obrigatorio?: boolean }) {
  const [termo, setTermo] = useState("");
  const [lista, setLista] = useState<Cliente[]>([]);
  const [aberto, setAberto] = useState(false);
  const [sel, setSel] = useState(0);
  const [modal, setModal] = useState<"novo" | "editar" | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (termo.trim().length < 2) return setLista([]);
    const t = setTimeout(async () => {
      const { data } = await supabaseBrowser().rpc("pesquisar_clientes", { p_termo: termo, p_limite: 8 });
      setLista((data ?? []) as Cliente[]);
      setSel(0);
      setAberto(true);
    }, 200);
    return () => clearTimeout(t);
  }, [termo]);

  useEffect(() => {
    const fora = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setAberto(false);
    document.addEventListener("mousedown", fora);
    return () => document.removeEventListener("mousedown", fora);
  }, []);

  function escolher(c: Cliente) {
    aoMudar(c);
    setTermo("");
    setLista([]);
    setAberto(false);
  }

  if (cliente) {
    return (
      <div className="flex items-start justify-between gap-3 rounded-lg border border-zinc-200 bg-white p-3">
        <div className="text-sm">
          <div className="font-semibold">{cliente.nome}</div>
          <div className="flex flex-wrap gap-x-3 text-zinc-600">
            {cliente.cpf_cnpj && <span>{formatarDocumento(cliente.cpf_cnpj)}</span>}
            {(cliente.celular || cliente.telefone) && (
              <span className="flex items-center gap-1"><Phone size={12} /> {formatarTelefone(cliente.celular || cliente.telefone)}</span>
            )}
            {cliente.cidade && <span>{cliente.cidade}/{cliente.uf}</span>}
          </div>
          {!cliente.cpf_cnpj && <div className="text-xs text-amber-700">Sem CPF/CNPJ: complete o cadastro se for emitir nota.</div>}
        </div>
        <div className="flex gap-1">
          <Botao type="button" variante="fantasma" tamanho="sm" onClick={() => setModal("editar")} title="Editar cadastro"><Pencil size={14} /></Botao>
          <Botao type="button" variante="fantasma" tamanho="sm" onClick={() => aoMudar(null)} title="Trocar cliente"><X size={14} /></Botao>
        </div>
        <Modal aberto={modal === "editar"} aoFechar={() => setModal(null)} titulo="Editar cliente" largura="max-w-3xl">
          <FormCliente cliente={cliente} compacto aoSalvar={(c) => { aoMudar(c); setModal(null); }} />
        </Modal>
      </div>
    );
  }

  return (
    <div ref={ref} className="relative flex gap-2">
      <div className="relative flex-1">
        <Entrada
          value={termo}
          onChange={(e) => setTermo(e.target.value)}
          onFocus={() => lista.length && setAberto(true)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(s + 1, lista.length - 1)); }
            if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
            if (e.key === "Enter" && lista[sel]) { e.preventDefault(); escolher(lista[sel]); }
            if (e.key === "Escape") setAberto(false);
          }}
          placeholder={`Cliente${obrigatorio ? " *" : ""}: nome, CPF/CNPJ ou telefone`}
          aria-label="Pesquisar cliente"
        />
        {aberto && termo.trim().length >= 2 && (
          <ul className="absolute z-30 mt-1 max-h-80 w-full overflow-auto rounded-md border border-zinc-200 bg-white shadow-lg">
            {lista.map((c, i) => (
              <li key={c.id}>
                <button type="button" onMouseDown={() => escolher(c)} className={cn("w-full px-3 py-2 text-left text-sm hover:bg-chama-50", i === sel && "bg-chama-100")}>
                  <div className="font-medium">{c.nome}</div>
                  <div className="text-xs text-zinc-500">
                    {[formatarDocumento(c.cpf_cnpj), formatarTelefone(c.celular || c.telefone), c.cidade].filter(Boolean).join(" · ")}
                  </div>
                </button>
              </li>
            ))}
            {lista.length === 0 && <li className="px-3 py-2 text-sm text-zinc-500">Nenhum cliente encontrado.</li>}
          </ul>
        )}
      </div>
      <Botao type="button" variante="secundario" onClick={() => setModal("novo")}>
        <UserPlus size={16} /> Novo cliente
      </Botao>
      <Modal aberto={modal === "novo"} aoFechar={() => setModal(null)} titulo="Cadastro rápido de cliente" largura="max-w-3xl">
        <FormCliente
          compacto
          inicial={/^\d[\d.\-/ ]+$/.test(termo) ? { cpf_cnpj: termo } : { nome: termo }}
          aoSalvar={(c) => { escolher(c); setModal(null); }}
        />
      </Modal>
    </div>
  );
}
