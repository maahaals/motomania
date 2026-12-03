"use client";
import { Fragment, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { dataHora, dinheiro, mensagemErro, quantidade } from "@/lib/utils";
import { Aviso, Cartao } from "@/components/ui";
import { CabecalhoRelatorio, presetPeriodo } from "@/components/relatorios/Periodo";

interface Linha {
  tecnico_id: number; tecnico: string; os_id: number; os_numero: number; data: string; tipo: "servico" | "peca";
  descricao: string; quantidade: number; base: number; percentual: number; comissao: number;
}

export default function Comissoes() {
  const [[de, ate], setPeriodo] = useState(presetPeriodo("mes"));
  const [linhas, setLinhas] = useState<Linha[] | null>(null);
  const [erro, setErro] = useState("");
  const [abertos, setAbertos] = useState<Set<number>>(new Set());
  const [detalhar, setDetalhar] = useState(false);

  useEffect(() => {
    setErro("");
    supabaseBrowser().rpc("relatorio_comissoes", { p_de: de, p_ate: ate }).then(({ data, error }) => {
      if (error) setErro(mensagemErro(error));
      else setLinhas((data ?? []) as Linha[]);
    });
  }, [de, ate]);

  const tecnicos = useMemo(() => {
    const m = new Map<number, { id: number; nome: string; os: Set<number>; baseS: number; comS: number; baseP: number; comP: number; itens: Linha[] }>();
    for (const l of linhas ?? []) {
      const t = m.get(l.tecnico_id) ?? { id: l.tecnico_id, nome: l.tecnico, os: new Set(), baseS: 0, comS: 0, baseP: 0, comP: 0, itens: [] };
      t.os.add(l.os_id);
      if (l.tipo === "servico") { t.baseS += Number(l.base); t.comS += Number(l.comissao); }
      else { t.baseP += Number(l.base); t.comP += Number(l.comissao); }
      t.itens.push(l);
      m.set(l.tecnico_id, t);
    }
    return [...m.values()].sort((a, b) => b.comS + b.comP - (a.comS + a.comP));
  }, [linhas]);
  const total = tecnicos.reduce((a, t) => a + t.comS + t.comP, 0);
  const aberto = (id: number) => detalhar || abertos.has(id);
  const alternar = (id: number) => setAbertos((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4">
      <CabecalhoRelatorio titulo="Comissões dos técnicos" de={de} ate={ate} aoMudar={(a, b) => setPeriodo([a, b])}>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={detalhar} onChange={(e) => setDetalhar(e.target.checked)} /> Detalhar todos</label>
      </CabecalhoRelatorio>
      <Aviso>{erro}</Aviso>
      <Cartao>
        {linhas === null ? <p className="text-sm text-zinc-500">Carregando…</p> : tecnicos.length === 0 ? (
          <p className="text-sm text-zinc-500">Nenhuma O.S. entregue com serviços/peças de técnicos no período.</p>
        ) : (
          <table className="tabela" data-testid="comissoes">
            <thead>
              <tr><th>Técnico</th><th className="num">O.S.</th><th className="num">Serviços</th><th className="num">Comissão serv.</th><th className="num">Peças</th><th className="num">Comissão peças</th><th className="num">Total a pagar</th></tr>
            </thead>
            <tbody>
              {tecnicos.map((t) => (
                <Fragment key={t.id}>
                  <tr className="cursor-pointer font-medium" onClick={() => alternar(t.id)}>
                    <td className="flex items-center gap-1">{aberto(t.id) ? <ChevronDown size={14} /> : <ChevronRight size={14} />}{t.nome}</td>
                    <td className="num">{t.os.size}</td>
                    <td className="num">{dinheiro(t.baseS)}</td>
                    <td className="num">{dinheiro(t.comS)}</td>
                    <td className="num">{dinheiro(t.baseP)}</td>
                    <td className="num">{dinheiro(t.comP)}</td>
                    <td className="num text-base font-bold">{dinheiro(t.comS + t.comP)}</td>
                  </tr>
                  {aberto(t.id) && t.itens.map((l, i) => (
                    <tr key={i} className="text-xs text-zinc-600">
                      <td className="pl-8" colSpan={2}>
                        <Link className="underline" href={`/os/${l.os_id}`}>O.S. {l.os_numero}</Link> · {dataHora(l.data)} · {l.tipo === "servico" ? "Serviço" : "Peça"}: {l.descricao}
                        {Number(l.quantidade) !== 1 && ` (${quantidade(l.quantidade)})`}
                      </td>
                      <td className="num" colSpan={3}>{dinheiro(l.base)} × {Number(l.percentual).toLocaleString("pt-BR")}%</td>
                      <td className="num" colSpan={2}>{dinheiro(l.comissao)}</td>
                    </tr>
                  ))}
                </Fragment>
              ))}
              <tr className="bg-zinc-50 font-bold"><td colSpan={6}>Total</td><td className="num">{dinheiro(total)}</td></tr>
            </tbody>
          </table>
        )}
        <p className="mt-3 text-xs text-zinc-500">
          Considera as O.S. entregues no período (data de saída). A base é o valor líquido de cada serviço/peça lançado para o técnico,
          com o percentual do cadastro do técnico.
        </p>
      </Cartao>
    </div>
  );
}
