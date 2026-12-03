"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ExternalLink, FileWarning, Search } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { dataHora, dinheiro, mensagemErro } from "@/lib/utils";
import { Aviso, Campo, Cartao, Entrada, Selecao, Selo } from "@/components/ui";
import { AMBIENTES, STATUS_DOC, TIPOS_DOC, type DocumentoFiscal } from "@/lib/fiscal/tipos";

interface Pendencia {
  origem_tipo: "venda" | "os";
  origem_id: number;
  numero: number;
  data: string;
  cliente_nome: string | null;
  valor_produtos: number;
  valor_servicos: number;
  falta_produtos: boolean;
  falta_servicos: boolean;
  solicitada: boolean;
}

const hojeMenos = (dias: number) => {
  const d = new Date(Date.now() - dias * 86400000);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
const link = (t: string, id: number) => (t === "os" ? `/os/${id}` : `/vendas/${id}`);

export function PainelFiscal({ provedor }: { provedor: { provedor: string | null; ambiente: string; pronto: boolean; falta?: string } }) {
  const [de, setDe] = useState(hojeMenos(30));
  const [ate, setAte] = useState(hojeMenos(0));
  const [todasVendas, setTodasVendas] = useState(false);
  const [pend, setPend] = useState<Pendencia[] | null>(null);
  const [docs, setDocs] = useState<(DocumentoFiscal & { clientes: { nome: string } | null })[] | null>(null);
  const [tipo, setTipo] = useState("");
  const [status, setStatus] = useState("");
  const [busca, setBusca] = useState("");
  const [erro, setErro] = useState("");

  const carregar = useCallback(async () => {
    const sb = supabaseBrowser();
    setErro("");
    const fim = new Date(`${ate}T00:00:00-03:00`);
    fim.setDate(fim.getDate() + 1);
    let q = sb.from("documentos_fiscais").select("*, clientes(nome)")
      .gte("created_at", new Date(`${de}T00:00:00-03:00`).toISOString())
      .lt("created_at", fim.toISOString())
      .order("id", { ascending: false }).limit(1000);
    if (tipo) q = q.eq("tipo", tipo);
    if (status) q = q.eq("status", status);
    const [p, d] = await Promise.all([
      sb.rpc("pendencias_fiscais", { p_de: de, p_ambiente: provedor.ambiente, p_todas: todasVendas }),
      q,
    ]);
    if (p.error || d.error) setErro(mensagemErro(p.error ?? d.error));
    setPend((p.data ?? []) as Pendencia[]);
    setDocs((d.data ?? []) as never);
  }, [de, ate, tipo, status, todasVendas, provedor.ambiente]);
  useEffect(() => { carregar(); }, [carregar]);

  const visiveis = useMemo(() => {
    const t = busca.trim().toLowerCase();
    if (!t || !docs) return docs ?? [];
    return docs.filter((d) => (d.clientes?.nome ?? "").toLowerCase().includes(t) || d.numero === t || (d.chave ?? "").includes(t));
  }, [docs, busca]);

  const totais = useMemo(() => {
    const ok = (docs ?? []).filter((d) => d.status === "autorizado" && d.ambiente === provedor.ambiente);
    return {
      produtos: ok.filter((d) => d.tipo !== "nfse").reduce((a, d) => a + Number(d.valor), 0),
      servicos: ok.filter((d) => d.tipo === "nfse").reduce((a, d) => a + Number(d.valor), 0),
    };
  }, [docs, provedor.ambiente]);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">Fiscal</h1>
        {provedor.pronto
          ? <Selo cor={provedor.ambiente === "producao" ? "verde" : "amarelo"}>{AMBIENTES[provedor.ambiente]}</Selo>
          : <Selo cor="vermelho">Provedor não configurado</Selo>}
      </div>
      {!provedor.pronto && (
        <Aviso tipo="info">
          {provedor.falta} A estrutura fiscal está pronta: na implantação basta configurar o provedor (Focus NFe), o certificado e os dados fiscais da loja.
        </Aviso>
      )}
      <Aviso>{erro}</Aviso>

      <div className="flex flex-wrap items-end gap-3">
        <Campo rotulo="De"><Entrada type="date" value={de} onChange={(e) => setDe(e.target.value)} /></Campo>
        <Campo rotulo="Até (documentos)"><Entrada type="date" value={ate} onChange={(e) => setAte(e.target.value)} /></Campo>
      </div>

      <Cartao titulo={<span className="flex items-center gap-2"><FileWarning size={16} /> Pendentes de nota</span>}
        acoes={<label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={todasVendas} onChange={(e) => setTodasVendas(e.target.checked)} /> Incluir vendas sem nota solicitada</label>}>
        {pend === null ? <p className="text-sm text-zinc-500">Carregando…</p> : pend.length === 0 ? (
          <p className="text-sm text-zinc-500">Nenhuma pendência no período.</p>
        ) : (
          <table className="tabela" data-testid="pendencias">
            <thead><tr><th>Origem</th><th>Data</th><th>Cliente</th><th>Falta</th><th className="num">Produtos</th><th className="num">Serviços</th><th /></tr></thead>
            <tbody>
              {pend.map((p) => (
                <tr key={`${p.origem_tipo}${p.origem_id}`}>
                  <td>{p.origem_tipo === "os" ? "O.S." : "Venda"} nº {p.numero}{p.solicitada && p.origem_tipo === "venda" && <Selo cor="azul">solicitada</Selo>}</td>
                  <td>{dataHora(p.data)}</td>
                  <td>{p.cliente_nome ?? "Consumidor"}</td>
                  <td className="flex gap-1">{p.falta_produtos && <Selo cor="amarelo">Produtos</Selo>}{p.falta_servicos && <Selo cor="amarelo">Serviços</Selo>}</td>
                  <td className="num">{Number(p.valor_produtos) ? dinheiro(p.valor_produtos) : ""}</td>
                  <td className="num">{Number(p.valor_servicos) ? dinheiro(p.valor_servicos) : ""}</td>
                  <td><Link className="text-sm font-medium text-chama-700 underline" href={link(p.origem_tipo, p.origem_id)}>Emitir</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Cartao>

      <Cartao titulo="Documentos emitidos">
        <div className="mb-3 flex flex-wrap items-end gap-3">
          <Campo rotulo="Tipo">
            <Selecao value={tipo} onChange={(e) => setTipo(e.target.value)}>
              <option value="">Todos</option>
              {Object.entries(TIPOS_DOC).map(([k, v]) => <option key={k} value={k}>{v.rotulo}</option>)}
            </Selecao>
          </Campo>
          <Campo rotulo="Situação">
            <Selecao value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">Todas</option>
              {Object.entries(STATUS_DOC).map(([k, v]) => <option key={k} value={k}>{v.rotulo}</option>)}
            </Selecao>
          </Campo>
          <div className="relative min-w-60 flex-1">
            <Search size={16} className="absolute left-2.5 top-2.5 text-zinc-400" />
            <Entrada className="pl-8" placeholder="Cliente, número ou chave" value={busca} onChange={(e) => setBusca(e.target.value)} />
          </div>
          <div className="text-sm">
            <div>Autorizadas — produtos: <b>{dinheiro(totais.produtos)}</b></div>
            <div>serviços: <b>{dinheiro(totais.servicos)}</b></div>
          </div>
        </div>
        {docs === null ? <p className="text-sm text-zinc-500">Carregando…</p> : visiveis.length === 0 ? (
          <p className="text-sm text-zinc-500">Nenhum documento no período.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="tabela">
              <thead><tr><th>Emissão</th><th>Tipo</th><th>Número</th><th>Origem</th><th>Cliente</th><th>Situação</th><th className="num">Valor</th><th>Arquivos</th></tr></thead>
              <tbody>
                {visiveis.map((d) => (
                  <tr key={d.id}>
                    <td>{dataHora(d.created_at)}</td>
                    <td>{TIPOS_DOC[d.tipo].rotulo}{d.ambiente !== "producao" && <div className="text-[10px] text-amber-700">{d.ambiente}</div>}</td>
                    <td>{d.numero ?? "—"}{d.serie ? `/${d.serie}` : ""}</td>
                    <td><Link className="underline" href={link(d.origem_tipo, d.origem_id)}>{d.origem_tipo === "os" ? "O.S." : "Venda"}</Link></td>
                    <td>{d.clientes?.nome ?? "Consumidor"}</td>
                    <td><Selo cor={STATUS_DOC[d.status].cor}>{STATUS_DOC[d.status].rotulo}</Selo>{d.status === "erro" && d.mensagem && <div className="max-w-64 text-[11px] text-red-700">{d.mensagem}</div>}</td>
                    <td className="num">{dinheiro(d.valor)}</td>
                    <td className="whitespace-nowrap">
                      {d.url_danfe && <a className="mr-2 inline-flex items-center gap-0.5 text-xs underline" href={d.url_danfe} target="_blank" rel="noreferrer"><ExternalLink size={11} />{d.tipo === "nfse" ? "DANFSe" : "DANFE"}</a>}
                      {d.url_xml && <a className="inline-flex items-center gap-0.5 text-xs underline" href={d.url_xml} target="_blank" rel="noreferrer"><ExternalLink size={11} />XML</a>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Cartao>
    </div>
  );
}
