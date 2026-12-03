"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Barcode, Scale, Trash2 } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Produto } from "@/lib/types";
import { cn, dataHora, dinheiro, mensagemErro, parseNumero, quantidade } from "@/lib/utils";
import { Aviso, Botao, Campo, Cartao, Entrada, Modal, Selo } from "@/components/ui";
import { usePerfil } from "@/components/shell/PerfilContext";
import { adicionarNaFila } from "@/lib/filaEtiquetas";

export interface Movimento {
  id: number;
  tipo: string;
  quantidade: number;
  saldo_anterior: number;
  saldo_posterior: number;
  custo_unitario: number | null;
  origem_tipo: string | null;
  origem_id: number | null;
  observacao: string | null;
  usuario: string;
  created_at: string;
}

const TIPOS: Record<string, string> = {
  cadastro_inicial: "Cadastro inicial", ajuste: "Ajuste", inventario: "Inventário", entrada_nota: "Entrada (nota)",
  venda: "Venda", estorno_venda: "Estorno de venda", os: "O.S.", estorno_os: "Estorno de O.S.", devolucao: "Devolução",
};

export function PainelEstoque({ produto, movimentos, codigosAdicionais }: { produto: Produto; movimentos: Movimento[]; codigosAdicionais: string[] }) {
  const router = useRouter();
  const { pode } = usePerfil();
  const [ajusteAberto, setAjusteAberto] = useState(false);
  const [novaQtd, setNovaQtd] = useState("");
  const [motivo, setMotivo] = useState("");
  const [novoCodigo, setNovoCodigo] = useState("");
  const [erro, setErro] = useState("");
  const [qtdEtiqueta, setQtdEtiqueta] = useState("1");
  const [msg, setMsg] = useState("");

  async function ajustar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    const { error } = await supabaseBrowser().rpc("ajustar_estoque", {
      p_produto_id: produto.id,
      p_nova_quantidade: parseNumero(novaQtd),
      p_motivo: motivo,
    });
    if (error) return setErro(mensagemErro(error));
    setAjusteAberto(false);
    setNovaQtd("");
    setMotivo("");
    router.refresh();
  }

  async function addCodigo(e: React.FormEvent) {
    e.preventDefault();
    if (!novoCodigo.trim()) return;
    setErro("");
    const { error } = await supabaseBrowser().from("produto_codigos_barras").insert({ codigo: novoCodigo.trim(), produto_id: produto.id });
    if (error) return setErro(mensagemErro(error));
    setNovoCodigo("");
    router.refresh();
  }

  async function removerCodigo(c: string) {
    if (!confirm(`Remover o código ${c}?`)) return;
    const { error } = await supabaseBrowser().from("produto_codigos_barras").delete().eq("codigo", c);
    if (error) return setErro(mensagemErro(error));
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-4">
      <Cartao
        titulo="Estoque"
        acoes={
          pode("admin", "gerente") && (
            <Botao tamanho="sm" variante="secundario" onClick={() => { setNovaQtd(String(produto.estoque_atual)); setAjusteAberto(true); }}>
              <Scale size={14} /> Ajustar
            </Botao>
          )
        }
      >
        <div className="grid grid-cols-3 gap-2 text-center">
          <Num rotulo="Em estoque" valor={quantidade(produto.estoque_atual)} />
          <Num rotulo="Reservado (O.S.)" valor={quantidade(produto.estoque_reservado)} cor={Number(produto.estoque_reservado) > 0 ? "text-amber-700" : "text-zinc-400"} />
          <Num rotulo="Disponível" valor={quantidade(produto.estoque_disponivel)} cor={Number(produto.estoque_disponivel) > 0 ? "text-emerald-700" : "text-red-600"} />
        </div>
        <div className="mt-3 text-xs text-zinc-500">Custo médio: {dinheiro(produto.custo_medio)}</div>
      </Cartao>

      <Cartao titulo="Etiqueta e códigos de barras">
        <div className="mb-3 flex items-end gap-2">
          <Campo rotulo="Qtd. etiquetas" className="w-28">
            <Entrada inputMode="numeric" value={qtdEtiqueta} onChange={(e) => setQtdEtiqueta(e.target.value)} />
          </Campo>
          <Botao variante="secundario" onClick={() => { adicionarNaFila(produto.id, Math.max(1, parseInt(qtdEtiqueta) || 1)); setMsg("Adicionado à fila de etiquetas."); }}>
            <Barcode size={16} /> Adicionar à fila
          </Botao>
        </div>
        <Aviso tipo="ok">{msg}</Aviso>
        <div className="mt-2 text-sm">
          <div className="mb-1 font-medium">Principal: <span className="font-mono">{produto.codigo_barras}</span></div>
          <div className="text-xs text-zinc-500">Códigos adicionais (ex.: código de fábrica de outro fornecedor) também localizam este produto no bipe.</div>
          <ul className="my-2 flex flex-col gap-1">
            {codigosAdicionais.map((c) => (
              <li key={c} className="flex items-center justify-between rounded bg-zinc-50 px-2 py-1 font-mono text-xs">
                {c}
                {pode("admin", "gerente") && (
                  <button onClick={() => removerCodigo(c)} className="text-zinc-400 hover:text-red-600" title="Remover"><Trash2 size={14} /></button>
                )}
              </li>
            ))}
          </ul>
          {pode("admin", "gerente", "balcao") && (
            <form onSubmit={addCodigo} className="flex gap-2">
              <Entrada value={novoCodigo} onChange={(e) => setNovoCodigo(e.target.value)} placeholder="Bipe outro código" className="font-mono" />
              <Botao type="submit" variante="secundario">Adicionar</Botao>
            </form>
          )}
        </div>
      </Cartao>

      <Aviso>{erro}</Aviso>

      <Cartao titulo="Movimentações">
        <div className="max-h-[480px] overflow-auto">
          <table className="tabela">
            <thead>
              <tr><th>Data</th><th>Tipo</th><th className="num">Qtd.</th><th className="num">Saldo</th></tr>
            </thead>
            <tbody>
              {movimentos.map((m) => (
                <tr key={m.id} title={[m.observacao, m.usuario].filter(Boolean).join(" · ")}>
                  <td className="whitespace-nowrap text-xs">{dataHora(m.created_at)}</td>
                  <td>
                    <Selo cor={Number(m.quantidade) > 0 ? "verde" : "vermelho"}>{TIPOS[m.tipo] ?? m.tipo}</Selo>
                    {m.observacao && <div className="text-xs text-zinc-500">{m.observacao}</div>}
                    {m.usuario && <div className="text-[11px] text-zinc-400">{m.usuario}</div>}
                  </td>
                  <td className={cn("num font-semibold", Number(m.quantidade) > 0 ? "text-emerald-700" : "text-red-600")}>
                    {Number(m.quantidade) > 0 ? "+" : ""}{quantidade(m.quantidade)}
                  </td>
                  <td className="num">{quantidade(m.saldo_posterior)}</td>
                </tr>
              ))}
              {movimentos.length === 0 && (
                <tr><td colSpan={4} className="py-4 text-center text-zinc-500">Sem movimentações.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Cartao>

      <Modal aberto={ajusteAberto} aoFechar={() => setAjusteAberto(false)} titulo="Ajuste de estoque">
        <form onSubmit={ajustar} className="flex flex-col gap-3">
          <p className="text-sm text-zinc-600">Saldo atual: <b>{quantidade(produto.estoque_atual)}</b>. Informe a quantidade contada.</p>
          <Campo rotulo="Nova quantidade"><Entrada autoFocus inputMode="decimal" value={novaQtd} onChange={(e) => setNovaQtd(e.target.value)} /></Campo>
          <Campo rotulo="Motivo *"><Entrada value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: contagem de inventário, avaria" required /></Campo>
          <Aviso>{erro}</Aviso>
          <Botao type="submit">Confirmar ajuste</Botao>
        </form>
      </Modal>
    </div>
  );
}

function Num({ rotulo, valor, cor }: { rotulo: string; valor: string; cor?: string }) {
  return (
    <div className="rounded-md bg-zinc-50 p-2">
      <div className="text-[11px] uppercase text-zinc-500">{rotulo}</div>
      <div className={cn("text-2xl font-bold tabular-nums", cor)}>{valor}</div>
    </div>
  );
}
