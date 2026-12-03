"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useBarcodeScanner } from "@/hooks/useBarcodeScanner";
import { CRITERIOS, type CriterioBusca, type Produto } from "@/lib/types";
import { cn, dinheiro, mensagemErro, quantidade } from "@/lib/utils";
import { Aviso, Entrada, Selecao, Tecla } from "@/components/ui";
import { useGruposMarcas } from "./useOpcoes";

export interface PesquisaProps {
  /** Enter / duplo clique numa linha (ou bipe com resultado único) */
  aoEscolher?: (p: Produto) => void;
  /** Chamado a cada nova lista de resultados */
  aoResultado?: (lista: Produto[], termo: string) => void;
  autoFoco?: boolean;
  mostrarCusto?: boolean;
  /** Conteúdo extra por linha (ex.: checkbox de etiqueta) */
  colunaExtra?: { titulo: string; render: (p: Produto) => React.ReactNode };
  className?: string;
  alturaTabela?: string;
}

export function PesquisaProdutos({ aoEscolher, aoResultado, autoFoco = true, mostrarCusto, colunaExtra, className, alturaTabela = "max-h-[60vh]" }: PesquisaProps) {
  const { grupos, marcas } = useGruposMarcas();
  const [termo, setTermo] = useState("");
  const [criterio, setCriterio] = useState<CriterioBusca>("geral");
  const [grupoId, setGrupoId] = useState<string>("");
  const [marcaId, setMarcaId] = useState<string>("");
  const [comEstoque, setComEstoque] = useState(false);
  const [lista, setLista] = useState<Produto[]>([]);
  const [selecionado, setSelecionado] = useState(0);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const [buscou, setBuscou] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const seq = useRef(0);
  const termoBuscado = useRef<string | null>(null);
  const cbResultado = useRef(aoResultado);
  cbResultado.current = aoResultado;
  const cbEscolher = useRef(aoEscolher);
  cbEscolher.current = aoEscolher;

  const pesquisar = useCallback(
    async (t: string, opts?: { escolherUnico?: boolean }) => {
      const id = ++seq.current;
      termoBuscado.current = null;
      setCarregando(true);
      setErro("");
      const { data, error } = await supabaseBrowser().rpc("pesquisar_produtos", {
        p_termo: t,
        p_criterio: criterio,
        p_grupo_id: grupoId ? Number(grupoId) : null,
        p_marca_id: marcaId ? Number(marcaId) : null,
        p_somente_ativos: true,
        p_somente_com_estoque: comEstoque,
        p_limite: 200,
      });
      if (id !== seq.current) return; // resposta antiga
      setCarregando(false);
      setBuscou(true);
      termoBuscado.current = t;
      if (error) {
        setErro(mensagemErro(error));
        return;
      }
      const res = (data ?? []) as Produto[];
      setLista(res);
      setSelecionado(0);
      cbResultado.current?.(res, t);
      if (opts?.escolherUnico && res.length >= 1 && res[0].codigo_barras === t.trim()) {
        cbEscolher.current?.(res[0]);
      }
    },
    [criterio, grupoId, marcaId, comEstoque],
  );

  // Pesquisa enquanto digita (com pequena espera) e quando muda filtro
  useEffect(() => {
    const t = setTimeout(() => {
      if (termo.trim().length >= 2 || grupoId || marcaId) pesquisar(termo);
      else if (!termo.trim()) {
        setLista([]);
        setBuscou(false);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [termo, pesquisar, grupoId, marcaId]);

  // Bipe com o foco fora do campo
  useBarcodeScanner((codigo) => {
    setTermo(codigo);
    inputRef.current?.focus();
    pesquisar(codigo, { escolherUnico: true });
  });

  // Saldo e preço em tempo real
  useEffect(() => {
    const sb = supabaseBrowser();
    const canal = sb
      .channel("produtos-pesquisa")
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "produtos" }, (payload) => {
        const n = payload.new as Partial<Produto> & { id: number };
        setLista((l) =>
          l.map((p) =>
            p.id === n.id
              ? {
                  ...p,
                  ...n,
                  grupo: p.grupo,
                  marca: p.marca,
                  estoque_disponivel: Number(n.estoque_atual ?? p.estoque_atual) - Number(n.estoque_reservado ?? p.estoque_reservado),
                }
              : p,
          ),
        );
      })
      .subscribe();
    return () => {
      sb.removeChannel(canal);
    };
  }, []);

  function teclado(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelecionado((s) => Math.min(s + 1, lista.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelecionado((s) => Math.max(s - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const atual = lista[selecionado];
      // Se o termo mudou desde a última busca, pesquisa; se não, escolhe a linha
      if (atual && termoBuscado.current === termo && !carregando) aoEscolher?.(atual);
      else pesquisar(termo, { escolherUnico: true });
    } else if (e.key === "Escape") {
      setTermo("");
      setLista([]);
      setBuscou(false);
    }
  }

  useEffect(() => {
    document.getElementById(`linha-prod-${selecionado}`)?.scrollIntoView({ block: "nearest" });
  }, [selecionado]);

  return (
    <div className={cn("flex flex-col gap-3", className)}>
      <div className="grid gap-2 md:grid-cols-[1fr_200px_170px_170px]">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" size={18} />
          <Entrada
            ref={inputRef}
            autoFocus={autoFoco}
            value={termo}
            onChange={(e) => setTermo(e.target.value)}
            onKeyDown={teclado}
            placeholder="Bipe o código de barras ou digite para pesquisar..."
            className="h-12 pl-10 text-base"
            aria-label="Pesquisar produto"
          />
        </div>
        <Selecao value={criterio} onChange={(e) => setCriterio(e.target.value as CriterioBusca)} className="h-12" aria-label="Critério de pesquisa">
          {CRITERIOS.map((c) => (
            <option key={c.valor} value={c.valor}>
              {c.rotulo}
            </option>
          ))}
        </Selecao>
        <Selecao value={grupoId} onChange={(e) => setGrupoId(e.target.value)} className="h-12" aria-label="Grupo">
          <option value="">Todos os grupos</option>
          {grupos.map((g) => (
            <option key={g.id} value={g.id}>
              {g.nome}
            </option>
          ))}
        </Selecao>
        <Selecao value={marcaId} onChange={(e) => setMarcaId(e.target.value)} className="h-12" aria-label="Fabricante / Marca">
          <option value="">Todas as marcas</option>
          {marcas.map((m) => (
            <option key={m.id} value={m.id}>
              {m.nome}
            </option>
          ))}
        </Selecao>
      </div>
      <div className="flex flex-wrap items-center gap-4 text-xs text-zinc-500">
        <label className="flex items-center gap-1.5">
          <input type="checkbox" checked={comEstoque} onChange={(e) => setComEstoque(e.target.checked)} /> Somente com estoque
        </label>
        <span>
          <Tecla>↑</Tecla> <Tecla>↓</Tecla> navegar · <Tecla>Enter</Tecla> abrir · <Tecla>Esc</Tecla> limpar
        </span>
        <span className="ml-auto">{carregando ? "Pesquisando..." : buscou ? `${lista.length} resultado(s)${lista.length === 200 ? " (refine a busca)" : ""}` : ""}</span>
      </div>
      <Aviso>{erro}</Aviso>

      <div className={cn("overflow-auto rounded-lg border border-zinc-200 bg-white", alturaTabela)}>
        <table className="tabela">
          <thead>
            <tr>
              {colunaExtra && <th>{colunaExtra.titulo}</th>}
              <th>Descrição</th>
              <th>Cód. Barras</th>
              <th>Núm. Fabricante</th>
              <th>Grupo</th>
              <th className="num">Valor</th>
              {mostrarCusto && <th className="num">Custo</th>}
              <th>Localização</th>
              <th className="num">Qtd. Disp.</th>
              <th>Utilização</th>
              <th>Marca</th>
            </tr>
          </thead>
          <tbody>
            {lista.map((p, i) => (
              <tr
                key={p.id}
                id={`linha-prod-${i}`}
                aria-selected={i === selecionado}
                className="cursor-pointer"
                onClick={() => setSelecionado(i)}
                onDoubleClick={() => aoEscolher?.(p)}
              >
                {colunaExtra && <td onClick={(e) => e.stopPropagation()}>{colunaExtra.render(p)}</td>}
                <td className="min-w-64 font-medium">{p.descricao}</td>
                <td className="font-mono text-xs">{p.codigo_barras}</td>
                <td className="font-mono text-xs">{p.numero_fabricante}</td>
                <td>{p.grupo}</td>
                <td className="num font-semibold">{dinheiro(p.preco_venda)}</td>
                {mostrarCusto && <td className="num text-zinc-500">{dinheiro(p.preco_custo)}</td>}
                <td className="whitespace-nowrap font-semibold text-sangue-700">{p.localizacao}</td>
                <td className={cn("num font-semibold", Number(p.estoque_disponivel) <= 0 ? "text-red-600" : "text-emerald-700")}>
                  {quantidade(p.estoque_disponivel)}
                  {Number(p.estoque_reservado) > 0 && (
                    <span className="block text-[10px] font-normal text-amber-700">+{quantidade(p.estoque_reservado)} reserv.</span>
                  )}
                </td>
                <td className="min-w-48 text-xs text-zinc-600">{p.aplicacao}</td>
                <td>{p.marca}</td>
              </tr>
            ))}
            {buscou && !carregando && lista.length === 0 && (
              <tr>
                <td colSpan={11} className="py-8 text-center text-zinc-500">
                  Nenhum produto encontrado.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
