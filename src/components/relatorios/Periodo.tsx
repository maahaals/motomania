"use client";
import type { ReactNode } from "react";
import { Printer } from "lucide-react";
import { Botao, Campo, Entrada } from "@/components/ui";

const iso = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);

export function presetPeriodo(p: "mes" | "mes_passado" | "trimestre" | "ano" | "12meses"): [string, string] {
  const h = new Date();
  const y = h.getFullYear();
  const m = h.getMonth();
  switch (p) {
    case "mes": return [iso(new Date(y, m, 1)), iso(h)];
    case "mes_passado": return [iso(new Date(y, m - 1, 1)), iso(new Date(y, m, 0))];
    case "trimestre": return [iso(new Date(y, m - 2, 1)), iso(h)];
    case "ano": return [iso(new Date(y, 0, 1)), iso(h)];
    case "12meses": return [iso(new Date(y, m - 11, 1)), iso(h)];
  }
}

const PRESETS: [Parameters<typeof presetPeriodo>[0], string][] = [
  ["mes", "Este mês"], ["mes_passado", "Mês passado"], ["trimestre", "Últimos 3 meses"], ["ano", "Este ano"], ["12meses", "12 meses"],
];

export const dataBR = (s: string) => s.split("-").reverse().join("/");

/** Cabeçalho de relatório: título, período (com atalhos) e impressão. */
export function CabecalhoRelatorio({ titulo, de, ate, aoMudar, children }: {
  titulo: string; de: string; ate: string; aoMudar: (de: string, ate: string) => void; children?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">{titulo}</h1>
        <span className="hidden text-sm text-zinc-600 print:inline">Período: {dataBR(de)} a {dataBR(ate)}</span>
        <Botao variante="secundario" tamanho="sm" className="no-print ml-auto" onClick={() => window.print()}><Printer size={14} /> Imprimir</Botao>
      </div>
      <div className="no-print flex flex-wrap items-end gap-3">
        <Campo rotulo="De"><Entrada type="date" value={de} onChange={(e) => aoMudar(e.target.value, ate)} /></Campo>
        <Campo rotulo="Até"><Entrada type="date" value={ate} onChange={(e) => aoMudar(de, e.target.value)} /></Campo>
        <div className="flex flex-wrap gap-1">
          {PRESETS.map(([k, r]) => (
            <button key={k} type="button" className="rounded-md border px-2 py-1.5 text-xs hover:bg-zinc-100" onClick={() => aoMudar(...presetPeriodo(k))}>{r}</button>
          ))}
        </div>
        {children}
      </div>
    </div>
  );
}
