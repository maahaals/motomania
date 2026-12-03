"use client";
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { cn, dinheiro, mensagemErro } from "@/lib/utils";
import { Aviso, Cartao } from "@/components/ui";
import { CabecalhoRelatorio, presetPeriodo } from "@/components/relatorios/Periodo";

interface Linha {
  mes?: string;
  qtd_vendas: number; qtd_os: number;
  receita_vendas: number; receita_pecas_os: number; receita_mao_obra: number; receita_outros_os: number;
  descontos: number; cmv: number; comissoes: number;
}

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const rotuloMes = (m: string) => `${MESES[Number(m.slice(5, 7)) - 1]}/${m.slice(2, 4)}`;

function calcular(l: Linha) {
  const n = (k: keyof Linha) => Number(l[k] ?? 0);
  const bruta = n("receita_vendas") + n("receita_pecas_os") + n("receita_mao_obra") + n("receita_outros_os");
  const liquida = bruta - n("descontos");
  const lucroBruto = liquida - n("cmv");
  const resultado = lucroBruto - n("comissoes");
  return { bruta, liquida, lucroBruto, resultado };
}

type Def = { rotulo: string; valor: (l: Linha) => number; tipo?: "total" | "sub" | "neg" | "pct" | "qtd" };
const pct = (a: number, b: number) => (b ? (a / b) * 100 : 0);
const LINHAS: Def[] = [
  { rotulo: "Vendas no balcão", valor: (l) => Number(l.receita_vendas) },
  { rotulo: "Peças aplicadas em O.S.", valor: (l) => Number(l.receita_pecas_os) },
  { rotulo: "Mão de obra (serviços)", valor: (l) => Number(l.receita_mao_obra) },
  { rotulo: "Deslocamento, guincho e outros", valor: (l) => Number(l.receita_outros_os) },
  { rotulo: "Receita bruta", valor: (l) => calcular(l).bruta, tipo: "sub" },
  { rotulo: "(−) Descontos concedidos", valor: (l) => -Number(l.descontos), tipo: "neg" },
  { rotulo: "Receita líquida", valor: (l) => calcular(l).liquida, tipo: "sub" },
  { rotulo: "(−) CMV — custo das mercadorias vendidas", valor: (l) => -Number(l.cmv), tipo: "neg" },
  { rotulo: "Lucro bruto", valor: (l) => calcular(l).lucroBruto, tipo: "sub" },
  { rotulo: "Margem bruta", valor: (l) => pct(calcular(l).lucroBruto, calcular(l).liquida), tipo: "pct" },
  { rotulo: "(−) Comissões dos técnicos", valor: (l) => -Number(l.comissoes), tipo: "neg" },
  { rotulo: "Resultado", valor: (l) => calcular(l).resultado, tipo: "total" },
  { rotulo: "Margem do resultado", valor: (l) => pct(calcular(l).resultado, calcular(l).liquida), tipo: "pct" },
  { rotulo: "Vendas finalizadas", valor: (l) => Number(l.qtd_vendas), tipo: "qtd" },
  { rotulo: "O.S. entregues", valor: (l) => Number(l.qtd_os), tipo: "qtd" },
];

export default function DRE() {
  const [[de, ate], setPeriodo] = useState(presetPeriodo("trimestre"));
  const [dados, setDados] = useState<{ meses: Linha[]; total: Linha } | null>(null);
  const [erro, setErro] = useState("");

  useEffect(() => {
    if (!de || !ate) return;
    setErro("");
    supabaseBrowser().rpc("relatorio_dre", { p_de: de, p_ate: ate }).then(({ data, error }) => {
      if (error) setErro(mensagemErro(error));
      else setDados(data as never);
    });
  }, [de, ate]);

  const colunas = dados ? (dados.meses.length > 1 ? [...dados.meses, { ...dados.total, mes: "Total" }] : [{ ...dados.total, mes: "Total" }]) : [];
  const fmt = (d: Def, v: number) => (d.tipo === "pct" ? `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%` : d.tipo === "qtd" ? String(v) : dinheiro(v));

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4">
      <CabecalhoRelatorio titulo="DRE gerencial" de={de} ate={ate} aoMudar={(a, b) => setPeriodo([a, b])} />
      <Aviso>{erro}</Aviso>
      {dados && (
        <Cartao>
          <div className="overflow-x-auto">
            <table className="tabela" data-testid="dre">
              <thead>
                <tr><th />{colunas.map((c) => <th key={c.mes} className="num">{c.mes === "Total" ? "Total" : rotuloMes(c.mes!)}</th>)}</tr>
              </thead>
              <tbody>
                {LINHAS.map((d) => (
                  <tr key={d.rotulo} className={cn(d.tipo === "sub" && "bg-zinc-50 font-semibold", d.tipo === "total" && "bg-carvao-900 font-bold text-white hover:bg-carvao-900", (d.tipo === "pct" || d.tipo === "qtd") && "text-xs text-zinc-500")}>
                    <td className={cn(!d.tipo || d.tipo === "neg" ? "pl-6" : "")}>{d.rotulo}</td>
                    {colunas.map((c) => {
                      const v = d.valor(c) || 0; // evita "-R$ 0,00"
                      return <td key={c.mes} className={cn("num", d.tipo === "total" && (v < 0 ? "text-red-300" : "text-ouro-400"), d.tipo === "neg" && v < 0 && "text-red-700")}>{fmt(d, v)}</td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-zinc-500">
            Regime de competência pela data de finalização da venda e de entrega da O.S.; vendas e O.S. canceladas não entram.
            O CMV usa o custo médio de cada item no momento da venda. Comissões calculadas sobre o valor líquido de cada serviço/peça.
            Despesas operacionais e impostos não fazem parte deste relatório.
          </p>
        </Cartao>
      )}
    </div>
  );
}
