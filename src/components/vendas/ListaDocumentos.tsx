"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Search } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { FormaPagamento, StatusVenda, TipoVenda } from "@/lib/types";
import { FORMAS, STATUS, TIPOS_VENDA } from "@/lib/vendas";
import { dataHora, dinheiro, mensagemErro } from "@/lib/utils";
import { Aviso, Botao, Campo, Entrada, Selecao, Selo } from "@/components/ui";

interface Linha {
  id: number;
  tipo: TipoVenda;
  numero: number;
  status: StatusVenda;
  total: number;
  created_at: string;
  finalizada_em: string | null;
  validade: string | null;
  cliente_nome: string | null;
  nota_solicitada: boolean;
  clientes: { nome: string } | null;
  venda_pagamentos: { forma: FormaPagamento; valor: number }[];
}

const hoje = () => new Date().toLocaleDateString("sv-SE"); // AAAA-MM-DD no fuso local
const diasAtras = (n: number) => new Date(Date.now() - n * 86400000).toLocaleDateString("sv-SE");

export function ListaDocumentos({ orcamentos }: { orcamentos?: boolean }) {
  const router = useRouter();
  const [de, setDe] = useState(orcamentos ? diasAtras(30) : hoje());
  const [ate, setAte] = useState(hoje());
  const [status, setStatus] = useState(orcamentos ? "pendentes" : "");
  const [tipo, setTipo] = useState("");
  const [busca, setBusca] = useState("");
  const [lista, setLista] = useState<Linha[]>([]);
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(false);

  useEffect(() => {
    setCarregando(true);
    let q = supabaseBrowser()
      .from("vendas")
      .select("id, tipo, numero, status, total, created_at, finalizada_em, validade, cliente_nome, nota_solicitada, clientes(nome), venda_pagamentos(forma, valor)")
      // limites do dia no fuso do computador da loja
      .gte("created_at", new Date(`${de}T00:00:00`).toISOString())
      .lte("created_at", new Date(`${ate}T23:59:59.999`).toISOString())
      .order("created_at", { ascending: false })
      .limit(1000);
    q = orcamentos ? q.eq("tipo", "orcamento") : q.in("tipo", tipo ? [tipo] : ["venda", "direta"]);
    if (status === "pendentes") q = q.in("status", ["aberto", "enviado", "aprovado"]);
    else if (status) q = q.eq("status", status);
    q.then(({ data, error }) => {
      setCarregando(false);
      if (error) return setErro(mensagemErro(error));
      setErro("");
      setLista((data ?? []) as unknown as Linha[]);
    });
  }, [de, ate, status, tipo, orcamentos]);

  const filtrada = useMemo(() => {
    const t = busca.trim().toLowerCase();
    if (!t) return lista;
    return lista.filter((v) => String(v.numero) === t || (v.clientes?.nome ?? v.cliente_nome ?? "").toLowerCase().includes(t));
  }, [lista, busca]);

  const resumo = useMemo(() => {
    const fin = filtrada.filter((v) => v.status === "finalizada");
    const total = fin.reduce((s, v) => s + Number(v.total), 0);
    const porForma = new Map<FormaPagamento, number>();
    fin.forEach((v) => v.venda_pagamentos.forEach((p) => porForma.set(p.forma, (porForma.get(p.forma) ?? 0) + Number(p.valor))));
    return { qtd: fin.length, total, ticket: fin.length ? total / fin.length : 0, porForma };
  }, [filtrada]);

  const abrir = (v: Linha) => router.push(v.tipo === "orcamento" ? `/vendas/orcamentos/${v.id}` : `/vendas/${v.id}`);

  return (
    <div className="mx-auto flex max-w-[1400px] flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">{orcamentos ? "Orçamentos" : "Histórico de vendas"}</h1>
        <Link href={orcamentos ? "/vendas/orcamentos/novo" : "/vendas/nova"}>
          <Botao><Plus size={16} /> {orcamentos ? "Novo orçamento" : "Nova venda"}</Botao>
        </Link>
      </div>

      <div className="grid gap-2 rounded-lg border border-zinc-200 bg-white p-3 md:grid-cols-[150px_150px_200px_200px_1fr]">
        <Campo rotulo="De"><Entrada type="date" value={de} onChange={(e) => setDe(e.target.value)} /></Campo>
        <Campo rotulo="Até"><Entrada type="date" value={ate} onChange={(e) => setAte(e.target.value)} /></Campo>
        <Campo rotulo="Situação">
          <Selecao value={status} onChange={(e) => setStatus(e.target.value)}>
            {orcamentos ? (
              <>
                <option value="pendentes">Pendentes (aberto/enviado/aprovado)</option>
                <option value="">Todas</option>
                {(["aberto", "enviado", "aprovado", "recusado", "convertido"] as StatusVenda[]).map((s) => <option key={s} value={s}>{STATUS[s].rotulo}</option>)}
              </>
            ) : (
              <>
                <option value="">Todas</option>
                <option value="finalizada">Finalizadas</option>
                <option value="cancelada">Canceladas</option>
              </>
            )}
          </Selecao>
        </Campo>
        {!orcamentos ? (
          <Campo rotulo="Tipo">
            <Selecao value={tipo} onChange={(e) => setTipo(e.target.value)}>
              <option value="">Vendas e vendas diretas</option>
              <option value="venda">Somente vendas com cliente</option>
              <option value="direta">Somente vendas diretas</option>
            </Selecao>
          </Campo>
        ) : <div />}
        <Campo rotulo="Buscar">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" size={16} />
            <Entrada value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Número ou nome do cliente" className="pl-9" />
          </div>
        </Campo>
      </div>

      {!orcamentos && (
        <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
          <Indicador rotulo="Vendido" valor={dinheiro(resumo.total)} destaque />
          <Indicador rotulo="Vendas" valor={String(resumo.qtd)} />
          <Indicador rotulo="Ticket médio" valor={dinheiro(resumo.ticket)} />
          {[...resumo.porForma.entries()].map(([f, v]) => <Indicador key={f} rotulo={FORMAS[f]} valor={dinheiro(v)} />)}
        </div>
      )}

      <Aviso>{erro}</Aviso>
      <div className="overflow-auto rounded-lg border border-zinc-200 bg-white">
        <table className="tabela">
          <thead>
            <tr>
              <th>Nº</th><th>Data</th>{!orcamentos && <th>Tipo</th>}<th>Cliente</th><th>Situação</th>
              {orcamentos && <th>Validade</th>}<th className="num">Total</th>
            </tr>
          </thead>
          <tbody>
            {filtrada.map((v) => (
              <tr key={v.id} className="cursor-pointer" onClick={() => abrir(v)}>
                <td className="font-semibold">{v.numero}</td>
                <td className="whitespace-nowrap">{dataHora(v.finalizada_em ?? v.created_at)}</td>
                {!orcamentos && <td>{TIPOS_VENDA[v.tipo]}{v.nota_solicitada && <Selo cor="azul">NF</Selo>}</td>}
                <td>{v.clientes?.nome ?? v.cliente_nome ?? <span className="text-zinc-400">Consumidor</span>}</td>
                <td><Selo cor={STATUS[v.status].cor}>{STATUS[v.status].rotulo}</Selo></td>
                {orcamentos && (
                  <td className={v.validade && v.validade < hoje() && ["aberto", "enviado"].includes(v.status) ? "text-red-600" : ""}>
                    {v.validade ? new Date(v.validade + "T12:00:00").toLocaleDateString("pt-BR") : ""}
                  </td>
                )}
                <td className="num font-semibold">{dinheiro(v.total)}</td>
              </tr>
            ))}
            {!carregando && filtrada.length === 0 && (
              <tr><td colSpan={7} className="py-8 text-center text-zinc-500">Nenhum registro no período.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Indicador({ rotulo, valor, destaque }: { rotulo: string; valor: string; destaque?: boolean }) {
  return (
    <div className={destaque ? "rounded-lg bg-carvao-900 p-3 text-white" : "rounded-lg border border-zinc-200 bg-white p-3"}>
      <div className={destaque ? "text-xs uppercase text-zinc-400" : "text-xs uppercase text-zinc-500"}>{rotulo}</div>
      <div className={destaque ? "text-xl font-bold tabular-nums text-ouro-400" : "text-xl font-bold tabular-nums"}>{valor}</div>
    </div>
  );
}
