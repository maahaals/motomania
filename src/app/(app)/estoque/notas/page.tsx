"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CloudDownload, FileUp, Search } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { lerNFe } from "@/lib/nfeXml";
import { dataHora, dinheiro, mensagemErro } from "@/lib/utils";
import { formatarDocumento } from "@/lib/vendas";
import { Aviso, Botao, Campo, Entrada, Selecao, Selo } from "@/components/ui";
import { STATUS_NOTA, type StatusNota } from "@/lib/notas";

interface Linha {
  id: number;
  chave: string;
  numero: number | null;
  serie: number | null;
  emissao: string | null;
  emitente_cnpj: string | null;
  emitente_nome: string | null;
  valor_total: number;
  status: StatusNota;
  origem: "xml" | "sefaz";
  situacao_sefaz: string | null;
  importada_em: string | null;
  created_at: string;
}


export default function NotasEntrada() {
  const router = useRouter();
  const [lista, setLista] = useState<Linha[]>([]);
  const [filtro, setFiltro] = useState("abertas");
  const [busca, setBusca] = useState("");
  const [erro, setErro] = useState("");
  const [ok, setOk] = useState("");
  const [ocupado, setOcupado] = useState("");
  const arquivo = useRef<HTMLInputElement>(null);

  const carregar = useCallback(() => {
    let q = supabaseBrowser()
      .from("notas_entrada")
      .select("id, chave, numero, serie, emissao, emitente_cnpj, emitente_nome, valor_total, status, origem, situacao_sefaz, importada_em, created_at")
      .order("emissao", { ascending: false, nullsFirst: false })
      .limit(500);
    if (filtro === "abertas") q = q.in("status", ["resumo", "pendente"]);
    else if (filtro) q = q.eq("status", filtro);
    q.then(({ data, error }) => (error ? setErro(mensagemErro(error)) : setLista((data ?? []) as Linha[])));
  }, [filtro]);
  useEffect(carregar, [carregar]);

  const visiveis = useMemo(() => {
    const t = busca.trim().toLowerCase();
    if (!t) return lista;
    const d = t.replace(/\D/g, "");
    return lista.filter((n) => (n.emitente_nome ?? "").toLowerCase().includes(t) || String(n.numero ?? "") === t || (d.length > 3 && (n.chave.includes(d) || (n.emitente_cnpj ?? "").includes(d))));
  }, [lista, busca]);

  async function importarArquivos(arqs: FileList | null) {
    if (!arqs?.length) return;
    setErro(""); setOk(""); setOcupado("Lendo XML...");
    const ids: number[] = [];
    const falhas: string[] = [];
    for (const a of Array.from(arqs)) {
      try {
        const lida = lerNFe(await a.text());
        const { data, error } = await supabaseBrowser().rpc("registrar_nota_entrada", { p_nota: lida.nota, p_itens: lida.itens });
        if (error) throw error;
        ids.push(Number(data));
      } catch (e) {
        falhas.push(`${a.name}: ${mensagemErro(e)}`);
      }
    }
    setOcupado("");
    if (arquivo.current) arquivo.current.value = "";
    if (falhas.length) setErro(falhas.join("\n"));
    if (ids.length === 1 && !falhas.length) return router.push(`/estoque/notas/${ids[0]}`);
    if (ids.length) setOk(`${ids.length} nota(s) prontas para conferência.`);
    setFiltro("abertas");
    carregar();
  }

  async function buscarSefaz() {
    setErro(""); setOk(""); setOcupado("Buscando notas na SEFAZ...");
    try {
      const r = await fetch("/api/notas/sincronizar", { method: "POST" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.erro ?? "Falha na busca.");
      setOk(j.novas ? `${j.novas} nota(s) nova(s) encontrada(s).` : "Nenhuma nota nova desde a última busca.");
      setFiltro("abertas");
      carregar();
    } catch (e) {
      setErro(mensagemErro(e));
    } finally {
      setOcupado("");
    }
  }

  return (
    <div className="mx-auto flex max-w-[1400px] flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">Notas de entrada</h1>
        <div className="flex flex-wrap gap-2">
          <Botao variante="secundario" onClick={buscarSefaz} disabled={!!ocupado}><CloudDownload size={16} /> Buscar notas na SEFAZ</Botao>
          <Botao onClick={() => arquivo.current?.click()} disabled={!!ocupado}><FileUp size={16} /> Importar XML</Botao>
          <input ref={arquivo} type="file" accept=".xml,text/xml,application/xml" multiple hidden aria-label="Arquivos XML" onChange={(e) => importarArquivos(e.target.files)} />
        </div>
      </div>

      <div className="grid gap-2 rounded-lg border border-zinc-200 bg-white p-3 md:grid-cols-[240px_1fr]">
        <Campo rotulo="Situação">
          <Selecao value={filtro} onChange={(e) => setFiltro(e.target.value)}>
            <option value="abertas">A conferir / baixar</option>
            <option value="importada">Importadas</option>
            <option value="ignorada">Ignoradas</option>
            <option value="">Todas</option>
          </Selecao>
        </Campo>
        <Campo rotulo="Buscar">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" size={16} />
            <Entrada value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Fornecedor, número, CNPJ ou chave" className="pl-9" />
          </div>
        </Campo>
      </div>

      {ocupado && <Aviso tipo="info">{ocupado}</Aviso>}
      {erro && <Aviso><span className="whitespace-pre-line">{erro}</span></Aviso>}
      <Aviso tipo="ok">{ok}</Aviso>

      <div className="overflow-auto rounded-lg border border-zinc-200 bg-white">
        <table className="tabela">
          <thead>
            <tr><th>Nº</th><th>Emissão</th><th>Fornecedor</th><th>CNPJ</th><th>Origem</th><th>Situação</th><th className="num">Valor</th></tr>
          </thead>
          <tbody>
            {visiveis.map((n) => (
              <tr key={n.id} className="cursor-pointer" onClick={() => router.push(`/estoque/notas/${n.id}`)}>
                <td className="font-semibold">{n.numero}{n.serie != null ? `/${n.serie}` : ""}</td>
                <td className="whitespace-nowrap">{dataHora(n.emissao)}</td>
                <td>{n.emitente_nome}</td>
                <td className="whitespace-nowrap text-xs">{formatarDocumento(n.emitente_cnpj)}</td>
                <td>{n.origem === "sefaz" ? "SEFAZ" : "XML"}</td>
                <td>
                  <Selo cor={STATUS_NOTA[n.status].cor}>{STATUS_NOTA[n.status].rotulo}</Selo>
                  {n.situacao_sefaz && n.situacao_sefaz !== "autorizada" && <Selo cor="vermelho">{n.situacao_sefaz}</Selo>}
                </td>
                <td className="num font-semibold">{dinheiro(n.valor_total)}</td>
              </tr>
            ))}
            {!visiveis.length && (
              <tr><td colSpan={7} className="py-8 text-center text-zinc-500">
                {filtro === "abertas" ? "Nenhuma nota para conferir. Importe o XML ou busque na SEFAZ." : "Nenhuma nota."}
              </td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
