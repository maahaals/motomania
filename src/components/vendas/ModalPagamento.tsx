"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Banknote, CreditCard, QrCode, Trash2, Wallet } from "lucide-react";
import type { FormaPagamento, Pagamento } from "@/lib/types";
import { FORMAS } from "@/lib/vendas";
import { cn, dinheiro, parseNumero } from "@/lib/utils";
import { Aviso, Botao, Campo, Entrada, Modal, Selecao } from "@/components/ui";

interface Linha {
  forma: FormaPagamento;
  valor: string;
  parcelas: number;
}

const ATALHOS: { forma: FormaPagamento; icone: React.ReactNode }[] = [
  { forma: "dinheiro", icone: <Banknote size={18} /> },
  { forma: "pix", icone: <QrCode size={18} /> },
  { forma: "debito", icone: <CreditCard size={18} /> },
  { forma: "credito", icone: <Wallet size={18} /> },
];

/** Recebimento: várias formas de pagamento, troco no dinheiro. */
export function ModalPagamento({
  aberto, total, aoFechar, aoConfirmar, processando, erro, permiteNota, notaInicial, titulo = "Recebimento", rotuloConfirmar = "Finalizar venda",
}: {
  aberto: boolean;
  total: number;
  aoFechar: () => void;
  aoConfirmar: (pagamentos: Pagamento[], troco: number, emitirNota: boolean) => void;
  processando: boolean;
  erro: string;
  permiteNota: boolean;
  notaInicial?: boolean;
  titulo?: string;
  rotuloConfirmar?: string;
}) {
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [nota, setNota] = useState(!!notaInicial);
  const confirmarRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (aberto) {
      setLinhas([]);
      setNota(!!notaInicial);
    }
  }, [aberto, notaInicial]);

  const informado = linhas.reduce((s, l) => s + parseNumero(l.valor), 0);
  const restante = Math.round((total - informado) * 100) / 100;
  const dinheiroInf = linhas.filter((l) => l.forma === "dinheiro").reduce((s, l) => s + parseNumero(l.valor), 0);
  const troco = restante < 0 ? Math.min(-restante, dinheiroInf) : 0;
  const excessoNaoDinheiro = restante < 0 && -restante > dinheiroInf + 0.001;
  const pronto = (restante <= 0.009 && !excessoNaoDinheiro) || (total === 0 && linhas.length === 0);

  function adicionar(forma: FormaPagamento) {
    const v = restante > 0 ? restante : 0;
    setLinhas((ls) => [...ls, { forma, valor: v ? v.toFixed(2).replace(".", ",") : "", parcelas: 1 }]);
  }

  const pagamentos = useMemo<Pagamento[]>(() => {
    // o troco sai do dinheiro: grava apenas o valor efetivamente pago
    let trocoRest = troco;
    return linhas
      .map((l) => {
        let valor = parseNumero(l.valor);
        if (l.forma === "dinheiro" && trocoRest > 0) {
          const tira = Math.min(trocoRest, valor);
          valor -= tira;
          trocoRest -= tira;
        }
        return { forma: l.forma, valor: Math.round(valor * 100) / 100, parcelas: l.parcelas };
      })
      .filter((p) => p.valor > 0);
  }, [linhas, troco]);

  useEffect(() => {
    if (!aberto) return;
    const h = (e: KeyboardEvent) => {
      const mapa: Record<string, FormaPagamento> = { F1: "dinheiro", F2: "pix", F3: "debito", F4: "credito" };
      if (mapa[e.key]) { e.preventDefault(); e.stopPropagation(); adicionar(mapa[e.key]); }
      if (e.key === "F10" && pronto) { e.preventDefault(); confirmarRef.current?.click(); }
    };
    window.addEventListener("keydown", h, true);
    return () => window.removeEventListener("keydown", h, true);
  });

  return (
    <Modal aberto={aberto} aoFechar={aoFechar} titulo={titulo} largura="max-w-xl">
      <div className="flex flex-col gap-4">
        <div className="rounded-lg bg-carvao-900 px-4 py-3 text-center text-white">
          <div className="text-xs uppercase text-zinc-400">Total a receber</div>
          <div className="text-4xl font-extrabold tabular-nums text-ouro-400">{dinheiro(total)}</div>
        </div>

        <div className="grid grid-cols-4 gap-2">
          {ATALHOS.map((a, i) => (
            <button key={a.forma} type="button" onClick={() => adicionar(a.forma)}
              className="flex flex-col items-center gap-1 rounded-lg border border-zinc-200 p-2 text-sm hover:border-chama-400 hover:bg-chama-50">
              {a.icone}
              <span>{FORMAS[a.forma].replace("Cartão de ", "")}</span>
              <span className="text-[10px] text-zinc-400">F{i + 1}</span>
            </button>
          ))}
        </div>

        {linhas.length > 0 && (
          <div className="flex flex-col gap-2">
            {linhas.map((l, i) => (
              <div key={i} className="grid grid-cols-[1fr_130px_90px_auto] items-end gap-2">
                <Campo rotulo="Forma">
                  <Selecao value={l.forma} onChange={(e) => setLinhas((ls) => ls.map((x, j) => (j === i ? { ...x, forma: e.target.value as FormaPagamento } : x)))}>
                    {Object.entries(FORMAS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </Selecao>
                </Campo>
                <Campo rotulo={l.forma === "dinheiro" ? "Valor recebido" : "Valor"}>
                  <Entrada autoFocus={i === linhas.length - 1} inputMode="decimal" value={l.valor}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => setLinhas((ls) => ls.map((x, j) => (j === i ? { ...x, valor: e.target.value } : x)))}
                    onKeyDown={(e) => e.key === "Enter" && pronto && confirmarRef.current?.click()}
                    className="text-right font-semibold" />
                </Campo>
                <Campo rotulo="Parcelas">
                  <Selecao value={l.parcelas} disabled={l.forma !== "credito"}
                    onChange={(e) => setLinhas((ls) => ls.map((x, j) => (j === i ? { ...x, parcelas: Number(e.target.value) } : x)))}>
                    {Array.from({ length: 12 }, (_, k) => k + 1).map((n) => <option key={n} value={n}>{n}x</option>)}
                  </Selecao>
                </Campo>
                <Botao type="button" variante="fantasma" onClick={() => setLinhas((ls) => ls.filter((_, j) => j !== i))} title="Remover"><Trash2 size={16} /></Botao>
              </div>
            ))}
          </div>
        )}

        <div className="grid grid-cols-2 gap-2 text-center">
          <div className={cn("rounded-lg p-2", restante > 0.009 ? "bg-amber-50 text-amber-800" : "bg-zinc-50 text-zinc-500")}>
            <div className="text-xs uppercase">Falta</div>
            <div className="text-xl font-bold tabular-nums">{dinheiro(Math.max(restante, 0))}</div>
          </div>
          <div className={cn("rounded-lg p-2", troco > 0 ? "bg-emerald-50 text-emerald-800" : "bg-zinc-50 text-zinc-500")}>
            <div className="text-xs uppercase">Troco</div>
            <div className="text-xl font-bold tabular-nums">{dinheiro(troco)}</div>
          </div>
        </div>
        {excessoNaoDinheiro && <Aviso>O valor passou do total e só o dinheiro pode gerar troco.</Aviso>}

        {permiteNota && (
          <label className="flex items-center gap-2 rounded-md border border-zinc-200 p-3 text-sm">
            <input type="checkbox" checked={nota} onChange={(e) => setNota(e.target.checked)} />
            Emitir nota fiscal desta venda (fica pendente no módulo Fiscal)
          </label>
        )}

        <Aviso>{erro}</Aviso>
        <Botao ref={confirmarRef} tamanho="lg" disabled={!pronto || processando} onClick={() => aoConfirmar(pagamentos, troco, nota)}>
          {processando ? "Processando..." : `${rotuloConfirmar} (F10)`}
        </Botao>
      </div>
    </Modal>
  );
}
