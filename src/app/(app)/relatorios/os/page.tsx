"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { supabaseBrowser } from "@/lib/supabase/client";
import { dataHora, dinheiro, mensagemErro } from "@/lib/utils";
import { Aviso, Campo, Cartao, Selecao, Selo } from "@/components/ui";
import { CabecalhoRelatorio, presetPeriodo } from "@/components/relatorios/Periodo";
import { STATUS_OS, type StatusOS } from "@/lib/os";

interface OS {
  id: number; numero: number; status: StatusOS; cliente_nome: string; veiculo_modelo: string | null; veiculo_marca: string | null;
  veiculo_placa: string | null; tecnico_nome: string | null; entrada_em: string; saida_em: string | null;
  total_mao_obra: number; total_pecas: number; deslocamento: number; guincho: number; outros: number; desconto_itens: number; desconto: number; total: number;
}

const n = (v: unknown) => Number(v ?? 0);
const extras = (o: OS) => n(o.deslocamento) + n(o.guincho) + n(o.outros);
const descontos = (o: OS) => n(o.desconto_itens) + n(o.desconto);

function agrupar(lista: OS[], chave: (o: OS) => string) {
  const m = new Map<string, { nome: string; qtd: number; mo: number; pecas: number; total: number }>();
  for (const o of lista) {
    const k = chave(o);
    const g = m.get(k) ?? { nome: k, qtd: 0, mo: 0, pecas: 0, total: 0 };
    g.qtd++; g.mo += n(o.total_mao_obra); g.pecas += n(o.total_pecas); g.total += n(o.total);
    m.set(k, g);
  }
  return [...m.values()].sort((a, b) => b.total - a.total || b.qtd - a.qtd);
}

function TabelaGrupo({ titulo, grupos, limite = 15 }: { titulo: string; grupos: ReturnType<typeof agrupar>; limite?: number }) {
  return (
    <Cartao titulo={titulo} className="quebra-evitar">
      {grupos.length === 0 ? <p className="text-sm text-zinc-500">Sem dados.</p> : (
        <table className="tabela">
          <thead><tr><th /><th className="num">O.S.</th><th className="num">Mão de obra</th><th className="num">Peças</th><th className="num">Total</th></tr></thead>
          <tbody>
            {grupos.slice(0, limite).map((g) => (
              <tr key={g.nome}><td>{g.nome}</td><td className="num">{g.qtd}</td><td className="num">{dinheiro(g.mo)}</td><td className="num">{dinheiro(g.pecas)}</td><td className="num font-semibold">{dinheiro(g.total)}</td></tr>
            ))}
          </tbody>
        </table>
      )}
      {grupos.length > limite && <p className="mt-1 text-xs text-zinc-500">+ {grupos.length - limite} outros</p>}
    </Cartao>
  );
}

export default function RelatorioOS() {
  const [[de, ate], setPeriodo] = useState(presetPeriodo("mes"));
  const [base, setBase] = useState<"saida_em" | "entrada_em">("saida_em");
  const [status, setStatus] = useState("");
  const [lista, setLista] = useState<OS[] | null>(null);
  const [erro, setErro] = useState("");

  useEffect(() => {
    setErro("");
    const fim = new Date(`${ate}T00:00:00-03:00`);
    fim.setDate(fim.getDate() + 1);
    let q = supabaseBrowser().from("vw_os")
      .select("id, numero, status, cliente_nome, veiculo_modelo, veiculo_marca, veiculo_placa, tecnico_nome, entrada_em, saida_em, total_mao_obra, total_pecas, deslocamento, guincho, outros, desconto_itens, desconto, total")
      .gte(base, new Date(`${de}T00:00:00-03:00`).toISOString()).lt(base, fim.toISOString())
      .order(base, { ascending: false }).limit(5000);
    if (status === "abertas") q = q.not("status", "in", "(entregue,cancelada)");
    else if (status) q = q.eq("status", status);
    q.then(({ data, error }) => (error ? setErro(mensagemErro(error)) : setLista((data ?? []) as OS[])));
  }, [de, ate, base, status]);

  const validas = useMemo(() => (lista ?? []).filter((o) => o.status !== "cancelada"), [lista]);
  const tot = useMemo(() => {
    const mo = validas.reduce((a, o) => a + n(o.total_mao_obra), 0);
    const pecas = validas.reduce((a, o) => a + n(o.total_pecas), 0);
    const ex = validas.reduce((a, o) => a + extras(o), 0);
    const desc = validas.reduce((a, o) => a + descontos(o), 0);
    const total = validas.reduce((a, o) => a + n(o.total), 0);
    return { mo, pecas, ex, desc, total, ticket: validas.length ? total / validas.length : 0, canceladas: (lista ?? []).length - validas.length };
  }, [validas, lista]);
  const porStatus = useMemo(() => agrupar(lista ?? [], (o) => STATUS_OS[o.status].rotulo), [lista]);
  const porModelo = useMemo(() => agrupar(validas, (o) => [o.veiculo_marca, o.veiculo_modelo].filter(Boolean).join(" ") || "Sem modelo"), [validas]);
  const porTecnico = useMemo(() => agrupar(validas, (o) => o.tecnico_nome ?? "Sem técnico responsável"), [validas]);
  const partMO = tot.mo + tot.pecas ? (tot.mo / (tot.mo + tot.pecas)) * 100 : 0;

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4">
      <CabecalhoRelatorio titulo="Relatório de Ordens de Serviço" de={de} ate={ate} aoMudar={(a, b) => setPeriodo([a, b])}>
        <Campo rotulo="Data considerada">
          <Selecao value={base} onChange={(e) => setBase(e.target.value as typeof base)}>
            <option value="saida_em">Entrega</option>
            <option value="entrada_em">Entrada</option>
          </Selecao>
        </Campo>
        <Campo rotulo="Situação">
          <Selecao value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Todas</option>
            <option value="abertas">Em aberto</option>
            {Object.entries(STATUS_OS).map(([k, v]) => <option key={k} value={k}>{v.rotulo}</option>)}
          </Selecao>
        </Campo>
      </CabecalhoRelatorio>
      <Aviso>{erro}</Aviso>
      {lista && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5" data-testid="resumo-os">
            {[
              ["O.S.", String(validas.length) + (tot.canceladas ? ` (+${tot.canceladas} canc.)` : "")],
              ["Mão de obra", dinheiro(tot.mo)],
              ["Peças", dinheiro(tot.pecas)],
              ["Total líquido", dinheiro(tot.total)],
              ["Ticket médio", dinheiro(tot.ticket)],
            ].map(([r, v]) => (
              <div key={r} className="rounded-xl border bg-white p-3">
                <div className="text-xs uppercase text-zinc-500">{r}</div>
                <div className="text-lg font-bold tabular-nums">{v}</div>
              </div>
            ))}
          </div>
          <Cartao titulo="Peças × mão de obra">
            <div className="flex h-5 overflow-hidden rounded-full bg-zinc-100 text-[11px] font-medium text-white">
              <div className="flex items-center justify-center bg-chama-600" style={{ width: `${partMO}%` }}>{partMO >= 12 && `Mão de obra ${partMO.toFixed(0)}%`}</div>
              <div className="flex flex-1 items-center justify-center bg-carvao-900">{100 - partMO >= 12 && `Peças ${(100 - partMO).toFixed(0)}%`}</div>
            </div>
            <p className="mt-2 text-xs text-zinc-600">
              Extras (deslocamento/guincho/outros): {dinheiro(tot.ex)} · Descontos: {dinheiro(tot.desc)}. Valores de mão de obra e peças antes dos descontos.
            </p>
          </Cartao>
          <div className="grid gap-4 lg:grid-cols-2">
            <TabelaGrupo titulo="Por situação" grupos={porStatus} />
            <TabelaGrupo titulo="Por técnico responsável" grupos={porTecnico} />
          </div>
          <TabelaGrupo titulo="Por modelo de moto" grupos={porModelo} limite={20} />
          <Cartao titulo={`Ordens de serviço (${lista.length})`}>
            <div className="overflow-x-auto">
              <table className="tabela">
                <thead><tr><th>Nº</th><th>{base === "saida_em" ? "Entrega" : "Entrada"}</th><th>Cliente</th><th>Moto</th><th>Técnico</th><th>Situação</th><th className="num">M.O.</th><th className="num">Peças</th><th className="num">Desc.</th><th className="num">Total</th></tr></thead>
                <tbody>
                  {lista.map((o) => (
                    <tr key={o.id}>
                      <td><Link className="underline" href={`/os/${o.id}`}>{o.numero}</Link></td>
                      <td className="whitespace-nowrap">{dataHora(o[base])}</td>
                      <td>{o.cliente_nome}</td>
                      <td>{[o.veiculo_modelo, o.veiculo_placa].filter(Boolean).join(" · ")}</td>
                      <td>{o.tecnico_nome}</td>
                      <td><Selo cor={STATUS_OS[o.status].cor}>{STATUS_OS[o.status].rotulo}</Selo></td>
                      <td className="num">{dinheiro(o.total_mao_obra)}</td>
                      <td className="num">{dinheiro(o.total_pecas)}</td>
                      <td className="num">{descontos(o) ? dinheiro(descontos(o)) : ""}</td>
                      <td className="num font-semibold">{dinheiro(o.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Cartao>
        </>
      )}
    </div>
  );
}
