"use client";
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { ScanBarcode, Search } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useBarcodeScanner } from "@/hooks/useBarcodeScanner";
import type { Produto } from "@/lib/types";
import { cn, dinheiro, parseNumero, quantidade } from "@/lib/utils";
import { Botao, Entrada, Modal, Tecla } from "@/components/ui";
import { PesquisaProdutos } from "@/components/produtos/PesquisaProdutos";

export interface EntradaItemRef {
  focar: () => void;
  abrirPesquisa: () => void;
}

/**
 * Campo de inclusão de itens: bipe o código, digite "3*código" para quantidade,
 * ou digite parte da descrição / nº de peça para pesquisar.
 */
export const EntradaItem = forwardRef<EntradaItemRef, { aoAdicionar: (p: Produto, qtd: number) => void; aoErro: (m: string) => void }>(
  function EntradaItem({ aoAdicionar, aoErro }, ref) {
    const [texto, setTexto] = useState("");
    const [lista, setLista] = useState<Produto[]>([]);
    const [sel, setSel] = useState(0);
    const [modal, setModal] = useState(false);
    const input = useRef<HTMLInputElement>(null);
    const seq = useRef(0);

    useImperativeHandle(ref, () => ({ focar: () => input.current?.focus(), abrirPesquisa: () => setModal(true) }));

    const separar = (t: string) => {
      const m = t.match(/^\s*(\d+(?:[.,]\d+)?)\s*\*\s*(.+)$/);
      return m ? { qtd: parseNumero(m[1]), termo: m[2].trim() } : { qtd: 1, termo: t.trim() };
    };

    useEffect(() => {
      const { termo } = separar(texto);
      if (termo.length < 2 || /^\d{6,}$/.test(termo)) return setLista([]);
      const id = ++seq.current;
      const t = setTimeout(async () => {
        const { data } = await supabaseBrowser().rpc("pesquisar_produtos", { p_termo: termo, p_criterio: "geral", p_limite: 8 });
        if (id === seq.current) {
          setLista((data ?? []) as Produto[]);
          setSel(0);
        }
      }, 200);
      return () => clearTimeout(t);
    }, [texto]);

    async function porCodigo(codigo: string, qtd: number) {
      const { data } = await supabaseBrowser().rpc("produto_por_codigo", { p_codigo: codigo });
      const p = (data as Produto[] | null)?.[0];
      if (p) {
        aoAdicionar(p, qtd);
        return true;
      }
      return false;
    }

    async function confirmar() {
      const { qtd, termo } = separar(texto);
      if (!termo) return;
      if (qtd <= 0) return aoErro("Quantidade inválida.");
      seq.current++; // descarta pesquisa em andamento
      if (!/\s/.test(termo) && (await porCodigo(termo, qtd))) {
        setTexto("");
        setLista([]);
        return;
      }
      const escolhido = lista[sel];
      if (escolhido) {
        aoAdicionar(escolhido, qtd);
        setTexto("");
        setLista([]);
      } else {
        aoErro(`Nenhum produto encontrado para "${termo}".`);
      }
    }

    useBarcodeScanner((codigo) => {
      porCodigo(codigo, 1).then((ok) => !ok && aoErro(`Código ${codigo} não cadastrado.`));
    }, !modal);

    return (
      <div className="relative">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <ScanBarcode className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" size={20} />
            <Entrada
              ref={input}
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") { e.preventDefault(); confirmar(); }
                else if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(s + 1, lista.length - 1)); }
                else if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
                else if (e.key === "Escape") { setTexto(""); setLista([]); }
              }}
              placeholder="Bipe o código, digite 3*código, ou pesquise por descrição / nº da peça"
              className="h-12 pl-11 text-base"
              aria-label="Adicionar item"
              autoComplete="off"
            />
          </div>
          <Botao type="button" variante="secundario" tamanho="lg" onClick={() => setModal(true)} title="Pesquisa avançada (F9)">
            <Search size={18} /> <span className="hidden md:inline">Pesquisa</span> <Tecla>F9</Tecla>
          </Botao>
        </div>
        {lista.length > 0 && (
          <ul className="absolute z-30 mt-1 w-full overflow-hidden rounded-md border border-zinc-200 bg-white shadow-lg">
            {lista.map((p, i) => (
              <li key={p.id}>
                <button
                  type="button"
                  onMouseDown={(e) => { e.preventDefault(); aoAdicionar(p, separar(texto).qtd); setTexto(""); setLista([]); input.current?.focus(); }}
                  className={cn("grid w-full grid-cols-[1fr_auto_auto_auto] items-center gap-4 px-3 py-2 text-left text-sm hover:bg-chama-50", i === sel && "bg-chama-100")}
                >
                  <span>
                    <span className="font-medium">{p.descricao}</span>
                    <span className="block text-xs text-zinc-500">{[p.codigo_barras, p.numero_fabricante, p.marca].filter(Boolean).join(" · ")}</span>
                  </span>
                  <span className="text-xs font-semibold text-sangue-700">{p.localizacao}</span>
                  <span className={cn("text-xs", Number(p.estoque_disponivel) > 0 ? "text-emerald-700" : "text-red-600")}>
                    {quantidade(p.estoque_disponivel)} disp.
                  </span>
                  <span className="font-semibold tabular-nums">{dinheiro(p.preco_venda)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <Modal aberto={modal} aoFechar={() => { setModal(false); input.current?.focus(); }} titulo="Pesquisar produto" largura="max-w-7xl">
          <PesquisaProdutos
            alturaTabela="max-h-[55vh]"
            aoEscolher={(p) => { aoAdicionar(p, 1); setModal(false); setTimeout(() => input.current?.focus(), 50); }}
          />
        </Modal>
      </div>
    );
  },
);
