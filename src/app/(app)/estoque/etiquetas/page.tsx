"use client";
import { useEffect, useMemo, useState } from "react";
import { Download, Printer, Trash2 } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { salvarFila, useFilaEtiquetas, adicionarNaFila } from "@/lib/filaEtiquetas";
import { gerarZPL, MODELOS, modeloPorId, type DadosEtiqueta } from "@/lib/etiquetas";
import { Etiqueta } from "@/components/etiquetas/Etiqueta";
import { PesquisaProdutos } from "@/components/produtos/PesquisaProdutos";
import { Aviso, Botao, Campo, Cartao, Entrada, Selecao } from "@/components/ui";
import { mensagemErro } from "@/lib/utils";
import { usePerfil } from "@/components/shell/PerfilContext";

type ProdEtq = DadosEtiqueta & { id: number };

export default function Etiquetas() {
  const fila = useFilaEtiquetas();
  const { pode } = usePerfil();
  const [produtos, setProdutos] = useState<Map<number, ProdEtq>>(new Map());
  const [modeloId, setModeloId] = useState("A4356");
  const [pular, setPular] = useState("0");
  const [dx, setDx] = useState("0");
  const [dy, setDy] = useState("0");
  const [msg, setMsg] = useState("");
  const [erro, setErro] = useState("");
  const modelo = modeloPorId(modeloId);

  // Configuração salva da loja
  useEffect(() => {
    supabaseBrowser().from("configuracoes").select("etiquetas").eq("id", 1).single().then(({ data }) => {
      const c = data?.etiquetas as { modelo?: string; deslocX?: number; deslocY?: number } | undefined;
      if (c?.modelo) setModeloId(c.modelo);
      if (c?.deslocX != null) setDx(String(c.deslocX));
      if (c?.deslocY != null) setDy(String(c.deslocY));
    });
  }, []);

  const ids = useMemo(() => fila.map((f) => f.id).sort().join(","), [fila]);
  useEffect(() => {
    if (!ids) return setProdutos(new Map());
    supabaseBrowser()
      .from("produtos")
      .select("id, descricao, localizacao, numero_fabricante, codigo_barras")
      .in("id", ids.split(",").map(Number))
      .then(({ data }) => setProdutos(new Map((data ?? []).map((p) => [p.id, p as ProdEtq]))));
  }, [ids]);

  const total = fila.reduce((s, f) => s + f.qtd, 0);
  const porFolha = modelo.colunas * modelo.linhas;

  async function salvarPadrao() {
    setErro("");
    const { error } = await supabaseBrowser()
      .from("configuracoes")
      .update({ etiquetas: { modelo: modeloId, modo: modelo.modo, deslocX: Number(dx) || 0, deslocY: Number(dy) || 0 } })
      .eq("id", 1);
    if (error) setErro(mensagemErro(error));
    else setMsg("Modelo salvo como padrão da loja.");
  }

  function imprimir() {
    const q = new URLSearchParams({ modelo: modeloId, pular, dx, dy });
    window.open(`/imprimir/etiquetas?${q}`, "_blank");
  }

  function baixarZPL() {
    const lista: DadosEtiqueta[] = [];
    fila.forEach((f) => {
      const p = produtos.get(f.id);
      if (p) for (let i = 0; i < f.qtd; i++) lista.push(p);
    });
    const blob = new Blob([gerarZPL(lista, modelo)], { type: "text/plain" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `etiquetas-${new Date().toISOString().slice(0, 10)}.zpl`;
    a.click();
  }

  const primeiro = fila.map((f) => produtos.get(f.id)).find(Boolean);

  return (
    <div className="mx-auto flex max-w-[1500px] flex-col gap-4">
      <h1 className="text-2xl font-bold">Etiquetas</h1>
      <div className="grid gap-4 xl:grid-cols-[1fr_420px]">
        <div className="flex flex-col gap-4">
          <Cartao
            titulo={`Fila de impressão · ${total} etiqueta(s)`}
            acoes={fila.length > 0 && <Botao variante="fantasma" tamanho="sm" onClick={() => confirm("Limpar a fila?") && salvarFila([])}>Limpar fila</Botao>}
          >
            {fila.length === 0 ? (
              <p className="text-sm text-zinc-500">Nenhum item. Adicione pela pesquisa abaixo, pelo cadastro do produto ou na entrada de nota.</p>
            ) : (
              <table className="tabela">
                <thead><tr><th>Produto</th><th>Local | Fabricante</th><th>Código</th><th className="num">Qtd.</th><th></th></tr></thead>
                <tbody>
                  {fila.map((f) => {
                    const p = produtos.get(f.id);
                    return (
                      <tr key={f.id}>
                        <td>{p?.descricao ?? "..."}</td>
                        <td className="text-xs">{p ? [p.localizacao, p.numero_fabricante].filter(Boolean).join(" | ") : ""}</td>
                        <td className="font-mono text-xs">{p?.codigo_barras}</td>
                        <td className="num">
                          <Entrada
                            className="h-8 w-20 text-right"
                            inputMode="numeric"
                            value={f.qtd}
                            onChange={(e) => salvarFila(fila.map((x) => (x.id === f.id ? { ...x, qtd: Math.max(0, parseInt(e.target.value) || 0) } : x)))}
                          />
                        </td>
                        <td>
                          <button onClick={() => salvarFila(fila.filter((x) => x.id !== f.id))} className="text-zinc-400 hover:text-red-600" title="Remover"><Trash2 size={16} /></button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </Cartao>
          <Cartao titulo="Adicionar produtos à fila">
            <PesquisaProdutos autoFoco={false} aoEscolher={(p) => adicionarNaFila(p.id)} alturaTabela="max-h-[40vh]" />
            <p className="mt-2 text-xs text-zinc-500">Enter ou duplo clique adiciona 1 etiqueta; bipar um código também adiciona.</p>
          </Cartao>
        </div>

        <div className="flex flex-col gap-4">
          <Cartao titulo="Modelo e impressão">
            <div className="flex flex-col gap-3">
              <Campo rotulo="Modelo">
                <Selecao value={modeloId} onChange={(e) => setModeloId(e.target.value)}>
                  <optgroup label="Folha A4 (impressora comum)">
                    {MODELOS.filter((m) => m.modo === "a4").map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
                  </optgroup>
                  <optgroup label="Etiquetadora térmica">
                    {MODELOS.filter((m) => m.modo === "termica").map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
                  </optgroup>
                </Selecao>
              </Campo>
              {modelo.modo === "a4" && (
                <Campo rotulo="Pular etiquetas já usadas na folha" dica={`Folha com ${porFolha} etiquetas. Ex.: 5 = começa na 6ª posição.`}>
                  <Entrada inputMode="numeric" value={pular} onChange={(e) => setPular(e.target.value.replace(/\D/g, ""))} />
                </Campo>
              )}
              <div className="grid grid-cols-2 gap-2">
                <Campo rotulo="Ajuste horizontal (mm)"><Entrada inputMode="decimal" value={dx} onChange={(e) => setDx(e.target.value)} /></Campo>
                <Campo rotulo="Ajuste vertical (mm)"><Entrada inputMode="decimal" value={dy} onChange={(e) => setDy(e.target.value)} /></Campo>
              </div>
              <Botao tamanho="lg" onClick={imprimir} disabled={!total}><Printer size={18} /> Imprimir {total} etiqueta(s)</Botao>
              {modelo.modo === "termica" && (
                <Botao variante="secundario" onClick={baixarZPL} disabled={!total}><Download size={16} /> Baixar arquivo ZPL (térmica)</Botao>
              )}
              {pode("admin", "gerente") && <Botao variante="fantasma" tamanho="sm" onClick={salvarPadrao}>Salvar como padrão da loja</Botao>}
              <Aviso tipo="ok">{msg}</Aviso>
              <Aviso>{erro}</Aviso>
            </div>
          </Cartao>
          <Cartao titulo="Prévia">
            <div className="flex justify-center rounded bg-zinc-100 p-4">
              <div className="bg-white shadow" style={{ zoom: 1.6 }}>
                <Etiqueta
                  modelo={modelo}
                  dado={primeiro ?? { descricao: "Paralama dianteiro Titan 150 vermelho", localizacao: "EXPOSITOR 7", numero_fabricante: "27908285444515", codigo_barras: "000000003664" }}
                />
              </div>
            </div>
          </Cartao>
        </div>
      </div>
    </div>
  );
}
