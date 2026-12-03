"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2, ClipboardCheck, ExternalLink, FileDown, MessageCircle, Printer, Save, ShoppingCart, Trash2, XCircle,
} from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Cliente, Pagamento, Produto, Venda, VendaItem } from "@/lib/types";
import { cn, dinheiro, mensagemErro, parseNumero, quantidade } from "@/lib/utils";
import { linkWhatsApp, mensagemOrcamento, STATUS } from "@/lib/vendas";
import { AreaTexto, Aviso, Botao, Campo, Cartao, Entrada, Modal, Selo, Tecla } from "@/components/ui";
import { SeletorCliente } from "@/components/clientes/SeletorCliente";
import { usePerfil } from "@/components/shell/PerfilContext";
import { EntradaItem, type EntradaItemRef } from "./EntradaItem";
import { ModalPagamento } from "./ModalPagamento";

export type ModoEditor = "venda" | "direta" | "orcamento";

interface ItemTela {
  produto_id: number;
  descricao: string;
  codigo_barras: string | null;
  numero_fabricante: string | null;
  localizacao: string | null;
  unidade: string;
  preco: number;
  disponivel: number;
  quantidade: string;
  desconto: string; // "5,00" ou "10%"
}

export interface DocumentoCarregado {
  venda: Venda;
  itens: VendaItem[];
  cliente: Cliente | null;
}

interface Rascunho {
  itens: ItemTela[];
  cliente: Cliente | null;
  desconto: string;
  observacoes: string;
  clienteNome?: string;
  clienteTelefone?: string;
}

/** "10%" => percentual sobre a base; "5,50" => valor */
function valorDesconto(txt: string, base: number) {
  const t = (txt ?? "").trim();
  if (!t) return 0;
  if (t.endsWith("%")) return Math.round(base * parseNumero(t.slice(0, -1))) / 100;
  return Math.round(parseNumero(t) * 100) / 100;
}

function itemDeProduto(p: Produto, qtd: number): ItemTela {
  return {
    produto_id: p.id,
    descricao: p.descricao,
    codigo_barras: p.codigo_barras,
    numero_fabricante: p.numero_fabricante,
    localizacao: p.localizacao,
    unidade: p.unidade,
    preco: Number(p.preco_venda),
    disponivel: Number(p.estoque_disponivel),
    quantidade: String(qtd).replace(".", ","),
    desconto: "",
  };
}

const TITULOS: Record<ModoEditor, string> = {
  venda: "Nova Venda",
  direta: "Venda Direta",
  orcamento: "Orçamento",
};

/**
 * Editor único para Nova Venda, Venda Direta e Orçamento.
 * - documento: orçamento existente (edição)
 * - origem: orçamento sendo convertido em venda
 */
export function EditorVenda({ modo, documento, origem }: { modo: ModoEditor; documento?: DocumentoCarregado; origem?: DocumentoCarregado }) {
  const router = useRouter();
  const { pode } = usePerfil();
  const base = documento ?? origem;
  const chaveRascunho = !base ? `motomania:rascunho:${modo}` : null;

  const [itens, setItens] = useState<ItemTela[]>(() =>
    (base?.itens ?? []).map((i) => ({
      produto_id: i.produto_id,
      descricao: i.descricao,
      codigo_barras: i.codigo_barras,
      numero_fabricante: i.numero_fabricante,
      localizacao: null,
      unidade: i.unidade,
      preco: Number(i.preco_unitario),
      disponivel: 0,
      quantidade: String(Number(i.quantidade)).replace(".", ","),
      desconto: Number(i.desconto) ? Number(i.desconto).toFixed(2).replace(".", ",") : "",
    })),
  );
  const [cliente, setCliente] = useState<Cliente | null>(base?.cliente ?? null);
  const [clienteNome, setClienteNome] = useState(base?.venda.cliente_nome ?? "");
  const [clienteTelefone, setClienteTelefone] = useState(base?.venda.cliente_telefone ?? "");
  const [desconto, setDesconto] = useState(base && Number(base.venda.desconto) ? Number(base.venda.desconto).toFixed(2).replace(".", ",") : "");
  const [observacoes, setObservacoes] = useState(base?.venda.observacoes ?? "");
  const [validade, setValidade] = useState(documento?.venda.validade ?? "");
  const [orc, setOrc] = useState<Venda | null>(documento?.venda ?? null);
  const [alterado, setAlterado] = useState(false);
  const [erro, setErro] = useState("");
  const [ok, setOk] = useState("");
  const [pagando, setPagando] = useState(false);
  const [processando, setProcessando] = useState(false);
  const [vendaFinalizada, setVendaFinalizada] = useState<{ venda: Venda; troco: number } | null>(null);
  const [carregouRascunho, setCarregouRascunho] = useState(false);
  const entrada = useRef<EntradaItemRef>(null);

  const somenteLeitura = !!orc && (orc.status === "convertido" || orc.status === "recusado");

  // Rascunho local (não perde o carrinho se trocar de tela)
  useEffect(() => {
    if (!chaveRascunho) return setCarregouRascunho(true);
    try {
      const r = JSON.parse(localStorage.getItem(chaveRascunho) || "null") as Rascunho | null;
      if (r?.itens?.length || r?.cliente) {
        setItens(r.itens ?? []);
        setCliente(r.cliente ?? null);
        setDesconto(r.desconto ?? "");
        setObservacoes(r.observacoes ?? "");
        setClienteNome(r.clienteNome ?? "");
        setClienteTelefone(r.clienteTelefone ?? "");
      }
    } catch {}
    setCarregouRascunho(true);
  }, [chaveRascunho]);

  useEffect(() => {
    if (!chaveRascunho || !carregouRascunho) return;
    const r: Rascunho = { itens, cliente, desconto, observacoes, clienteNome, clienteTelefone };
    if (itens.length || cliente) localStorage.setItem(chaveRascunho, JSON.stringify(r));
    else localStorage.removeItem(chaveRascunho);
  }, [chaveRascunho, carregouRascunho, itens, cliente, desconto, observacoes, clienteNome, clienteTelefone]);

  // Localização e disponível atualizados dos itens carregados de um documento
  const idsBase = useMemo(() => (base?.itens ?? []).map((i) => i.produto_id).join(","), [base]);
  useEffect(() => {
    if (!idsBase) return;
    supabaseBrowser()
      .from("vw_produtos")
      .select("id, localizacao, estoque_disponivel")
      .in("id", idsBase.split(",").map(Number))
      .then(({ data }) => {
        const m = new Map((data ?? []).map((p: { id: number; localizacao: string | null; estoque_disponivel: number }) => [p.id, p]));
        setItens((l) => l.map((i) => (m.has(i.produto_id) ? { ...i, localizacao: m.get(i.produto_id)!.localizacao, disponivel: Number(m.get(i.produto_id)!.estoque_disponivel) } : i)));
      });
  }, [idsBase]);

  // Saldo em tempo real
  useEffect(() => {
    const sb = supabaseBrowser();
    const canal = sb
      .channel(`editor-venda-${modo}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "produtos" }, (payload) => {
        const n = payload.new as { id: number; estoque_atual: number; estoque_reservado: number; localizacao: string | null };
        setItens((l) => l.map((i) => (i.produto_id === n.id ? { ...i, disponivel: Number(n.estoque_atual) - Number(n.estoque_reservado), localizacao: n.localizacao } : i)));
      })
      .subscribe();
    return () => { sb.removeChannel(canal); };
  }, [modo]);

  const mudar = useCallback(() => { setAlterado(true); setOk(""); }, []);

  const adicionar = useCallback((p: Produto, qtd: number) => {
    setErro("");
    setItens((l) => {
      const i = l.findIndex((x) => x.produto_id === p.id);
      if (i >= 0) {
        const novo = [...l];
        novo[i] = { ...novo[i], quantidade: String(parseNumero(novo[i].quantidade) + qtd).replace(".", ","), disponivel: Number(p.estoque_disponivel) };
        return novo;
      }
      return [...l, itemDeProduto(p, qtd)];
    });
    mudar();
  }, [mudar]);

  const calc = useMemo(() => {
    const linhas = itens.map((i) => {
      const qtd = parseNumero(i.quantidade);
      const bruto = Math.round(i.preco * qtd * 100) / 100;
      const desc = Math.min(valorDesconto(i.desconto, bruto), bruto);
      return { qtd, bruto, desc, total: Math.round((bruto - desc) * 100) / 100 };
    });
    const subtotal = linhas.reduce((s, l) => s + l.bruto, 0);
    const descItens = linhas.reduce((s, l) => s + l.desc, 0);
    const descGeral = valorDesconto(desconto, subtotal - descItens);
    const total = Math.round((subtotal - descItens - descGeral) * 100) / 100;
    return { linhas, subtotal, descItens, descGeral, total, pctDesc: subtotal ? ((descItens + descGeral) / subtotal) * 100 : 0 };
  }, [itens, desconto]);

  const itensPayload = () =>
    itens.map((i, k) => ({ produto_id: i.produto_id, quantidade: calc.linhas[k].qtd, desconto: calc.linhas[k].desc }));

  function validar(): boolean {
    setErro("");
    if (!itens.length) return setErro("Inclua ao menos um item."), false;
    const invalido = calc.linhas.findIndex((l) => !(l.qtd > 0));
    if (invalido >= 0) return setErro(`Quantidade inválida em "${itens[invalido].descricao}".`), false;
    if (calc.total < 0) return setErro("O desconto é maior que o total."), false;
    return true;
  }

  // ---------------------------------------------------------------- Venda
  function abrirPagamento() {
    if (!validar()) return;
    if (modo === "venda" && !cliente) return setErro("Selecione o cliente. Para vender sem cliente, use a Venda Direta (F3).");
    setPagando(true);
  }

  async function finalizar(pagamentos: Pagamento[], troco: number, emitirNota: boolean) {
    setProcessando(true);
    setErro("");
    const { data, error } = await supabaseBrowser().rpc("finalizar_venda", {
      p_dados: {
        cliente_id: modo === "venda" ? cliente?.id ?? null : null,
        desconto: calc.descGeral,
        observacoes,
        orcamento_id: origem?.venda.id ?? null,
        nota_solicitada: emitirNota,
      },
      p_itens: itensPayload(),
      p_pagamentos: pagamentos,
    });
    setProcessando(false);
    if (error) return setErro(mensagemErro(error));
    setPagando(false);
    setVendaFinalizada({ venda: data as Venda, troco });
    if (chaveRascunho) localStorage.removeItem(chaveRascunho);
  }

  function novaVenda() {
    setVendaFinalizada(null);
    setItens([]);
    setCliente(null);
    setDesconto("");
    setObservacoes("");
    setAlterado(false);
    if (origem) router.push(modo === "direta" ? "/vendas/direta" : "/vendas/nova");
    setTimeout(() => entrada.current?.focar(), 50);
  }

  // ------------------------------------------------------------ Orçamento
  async function salvarOrcamento(): Promise<Venda | null> {
    if (!validar()) return null;
    setProcessando(true);
    const { data, error } = await supabaseBrowser().rpc("salvar_orcamento", {
      p_id: orc?.id ?? null,
      p_dados: {
        cliente_id: cliente?.id ?? null,
        cliente_nome: cliente ? null : clienteNome,
        cliente_telefone: cliente ? null : clienteTelefone,
        desconto: calc.descGeral,
        observacoes,
        validade: validade || null,
      },
      p_itens: itensPayload(),
    });
    setProcessando(false);
    if (error) {
      setErro(mensagemErro(error));
      return null;
    }
    const v = data as Venda;
    setOrc(v);
    setValidade(v.validade ?? "");
    setAlterado(false);
    setOk(`Orçamento nº ${v.numero} salvo.`);
    if (chaveRascunho) localStorage.removeItem(chaveRascunho);
    if (!documento) router.replace(`/vendas/orcamentos/${v.id}`);
    return v;
  }

  async function garantirSalvo() {
    if (orc && !alterado) return orc;
    return salvarOrcamento();
  }

  async function abrirPdf() {
    // abre a janela já (evita bloqueio de pop-up) e aponta para o PDF depois de salvar
    const janela = window.open("about:blank", "_blank");
    const v = await garantirSalvo();
    if (!v) return janela?.close();
    const url = `/api/orcamentos/${v.token_publico}/pdf`;
    if (janela) janela.location.href = url;
    else window.open(url, "_blank");
  }

  async function enviarWhatsApp() {
    // abre a janela já (evita bloqueio de pop-up) e preenche depois de salvar
    const janela = window.open("about:blank", "_blank");
    const v = await garantirSalvo();
    if (!v) return janela?.close();
    const { data: loja } = await supabaseBrowser().from("configuracoes").select("nome_fantasia").eq("id", 1).single();
    const texto = mensagemOrcamento({
      numero: v.numero,
      cliente: cliente?.nome ?? clienteNome,
      itens: itens.map((i, k) => ({ descricao: i.descricao, quantidade: calc.linhas[k].qtd, total: calc.linhas[k].total })),
      total: Number(v.total),
      validade: v.validade,
      link: `${window.location.origin}/o/${v.token_publico}`,
      loja: loja?.nome_fantasia ?? "Motomania",
    });
    const url = linkWhatsApp(cliente?.celular || cliente?.telefone || clienteTelefone, texto);
    if (janela) janela.location.href = url;
    else window.open(url, "_blank");
    await supabaseBrowser().rpc("atualizar_status_orcamento", { p_id: v.id, p_status: "enviado" });
    if (v.status === "aberto") setOrc({ ...v, status: "enviado" });
  }

  async function mudarStatus(status: "aprovado" | "recusado" | "aberto") {
    if (!orc) return;
    const { error } = await supabaseBrowser().rpc("atualizar_status_orcamento", { p_id: orc.id, p_status: status });
    if (error) return setErro(mensagemErro(error));
    setOrc({ ...orc, status });
  }

  async function converter() {
    const v = await garantirSalvo();
    if (!v) return;
    router.push(`${v.cliente_id ? "/vendas/nova" : "/vendas/direta"}?orcamento=${v.id}`);
  }

  // ----------------------------------------------------------- Teclado
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (pagando || vendaFinalizada) return;
      if (e.key === "F10") {
        e.preventDefault();
        if (modo === "orcamento") salvarOrcamento();
        else abrirPagamento();
      } else if (e.key === "F9") {
        e.preventDefault();
        entrada.current?.abrirPesquisa();
      } else if (e.key === "F8") {
        e.preventDefault();
        entrada.current?.focar();
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  });

  const setItem = (k: number, campo: "quantidade" | "desconto", v: string) => {
    setItens((l) => l.map((x, j) => (j === k ? { ...x, [campo]: v } : x)));
    mudar();
  };

  const titulo = modo === "orcamento" ? (orc ? `Orçamento nº ${orc.numero}` : "Novo Orçamento") : TITULOS[modo];

  return (
    <div className="mx-auto flex max-w-[1500px] flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-bold">{titulo}</h1>
          {orc && <Selo cor={STATUS[orc.status].cor}>{STATUS[orc.status].rotulo}</Selo>}
          {origem && <Selo cor="azul">Convertendo orçamento nº {origem.venda.numero}</Selo>}
          {alterado && orc && <Selo cor="amarelo">alterações não salvas</Selo>}
        </div>
        <div className="flex gap-2 text-xs text-zinc-500">
          <span><Tecla>F8</Tecla> item</span>
          <span><Tecla>F9</Tecla> pesquisa</span>
          <span><Tecla>F10</Tecla> {modo === "orcamento" ? "salvar" : "finalizar"}</span>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_360px]">
        <div className="flex min-w-0 flex-col gap-4">
          {modo !== "direta" && (
            <div className="flex flex-col gap-2">
              <SeletorCliente cliente={cliente} aoMudar={(c) => { setCliente(c); mudar(); }} obrigatorio={modo === "venda"} />
              {modo === "orcamento" && !cliente && (
                <div className="grid gap-2 sm:grid-cols-2">
                  <Entrada value={clienteNome} onChange={(e) => { setClienteNome(e.target.value); mudar(); }} placeholder="...ou só o nome do cliente (sem cadastro)" disabled={somenteLeitura} />
                  <Entrada value={clienteTelefone} onChange={(e) => { setClienteTelefone(e.target.value); mudar(); }} placeholder="WhatsApp do cliente" inputMode="tel" disabled={somenteLeitura} />
                </div>
              )}
            </div>
          )}

          {!somenteLeitura && <EntradaItem ref={entrada} aoAdicionar={adicionar} aoErro={setErro} />}

          <div className="overflow-auto rounded-lg border border-zinc-200 bg-white">
            <table className="tabela">
              <thead>
                <tr>
                  <th>#</th><th>Descrição</th><th>Local</th><th className="num">Disp.</th>
                  <th className="num">Qtd.</th><th className="num">Unit.</th><th className="num">Desconto</th><th className="num">Total</th><th></th>
                </tr>
              </thead>
              <tbody>
                {itens.map((i, k) => {
                  const l = calc.linhas[k];
                  const falta = l.qtd > i.disponivel;
                  return (
                    <tr key={i.produto_id}>
                      <td className="text-zinc-400">{k + 1}</td>
                      <td className="min-w-64">
                        <div className="font-medium">{i.descricao}</div>
                        <div className="font-mono text-[11px] text-zinc-500">{[i.codigo_barras, i.numero_fabricante].filter(Boolean).join(" · ")}</div>
                      </td>
                      <td className="whitespace-nowrap font-semibold text-sangue-700">{i.localizacao}</td>
                      <td className={cn("num", falta ? "font-semibold text-red-600" : "text-emerald-700")} title={falta ? "Quantidade maior que o disponível em estoque" : undefined}>
                        {quantidade(i.disponivel)}
                      </td>
                      <td className="num">
                        <Entrada className="h-8 w-20 text-right" inputMode="decimal" value={i.quantidade} disabled={somenteLeitura}
                          onFocus={(e) => e.target.select()} onChange={(e) => setItem(k, "quantidade", e.target.value)} aria-label="Quantidade" />
                      </td>
                      <td className="num">{dinheiro(i.preco)}</td>
                      <td className="num">
                        <Entrada className="h-8 w-24 text-right" value={i.desconto} placeholder="0 ou %" disabled={somenteLeitura}
                          onChange={(e) => setItem(k, "desconto", e.target.value)} aria-label="Desconto do item" />
                      </td>
                      <td className="num font-semibold">{dinheiro(l.total)}</td>
                      <td>
                        {!somenteLeitura && (
                          <button onClick={() => { setItens((x) => x.filter((_, j) => j !== k)); mudar(); }} className="text-zinc-400 hover:text-red-600" title="Remover item">
                            <Trash2 size={16} />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {itens.length === 0 && (
                  <tr><td colSpan={9} className="py-10 text-center text-zinc-400">Bipe ou pesquise um produto para começar.</td></tr>
                )}
              </tbody>
            </table>
          </div>
          <Campo rotulo="Observações">
            <AreaTexto rows={2} value={observacoes} onChange={(e) => { setObservacoes(e.target.value); mudar(); }} disabled={somenteLeitura}
              placeholder={modo === "orcamento" ? "Ex.: prazo de entrega, condições de pagamento" : ""} />
          </Campo>
        </div>

        {/* Resumo */}
        <div className="flex flex-col gap-4 xl:sticky xl:top-0 xl:self-start">
          <Cartao>
            <dl className="flex flex-col gap-2 text-sm">
              <div className="flex justify-between"><dt>Itens</dt><dd>{itens.length} ({quantidade(calc.linhas.reduce((s, l) => s + l.qtd, 0))} un.)</dd></div>
              <div className="flex justify-between"><dt>Subtotal</dt><dd className="tabular-nums">{dinheiro(calc.subtotal)}</dd></div>
              {calc.descItens > 0 && <div className="flex justify-between text-red-700"><dt>Desconto nos itens</dt><dd className="tabular-nums">− {dinheiro(calc.descItens)}</dd></div>}
              <div className="flex items-center justify-between gap-2">
                <dt>Desconto geral</dt>
                <dd><Entrada className="h-8 w-28 text-right" value={desconto} placeholder="0 ou %" disabled={somenteLeitura}
                  onChange={(e) => { setDesconto(e.target.value); mudar(); }} aria-label="Desconto geral" /></dd>
              </div>
              {calc.descGeral > 0 && desconto.includes("%") && <div className="text-right text-xs text-red-700">− {dinheiro(calc.descGeral)}</div>}
              {calc.pctDesc > 0 && <div className="text-right text-xs text-zinc-500">Desconto total: {calc.pctDesc.toFixed(1)}%</div>}
              {modo === "orcamento" && (
                <div className="flex items-center justify-between gap-2">
                  <dt>Validade</dt>
                  <dd><Entrada type="date" className="h-8 w-40" value={validade} disabled={somenteLeitura} onChange={(e) => { setValidade(e.target.value); mudar(); }} /></dd>
                </div>
              )}
            </dl>
            <div className="mt-4 rounded-lg bg-carvao-900 px-4 py-3 text-right">
              <div className="text-xs uppercase text-zinc-400">Total</div>
              <div className="text-4xl font-extrabold tabular-nums text-ouro-400">{dinheiro(calc.total)}</div>
            </div>
          </Cartao>

          <Aviso>{erro}</Aviso>
          <Aviso tipo="ok">{ok}</Aviso>

          {modo !== "orcamento" ? (
            <Botao tamanho="lg" className="h-14 text-lg" onClick={abrirPagamento} disabled={!itens.length}>
              <ShoppingCart size={20} /> Finalizar (F10)
            </Botao>
          ) : (
            <div className="flex flex-col gap-2">
              {!somenteLeitura && (
                <Botao tamanho="lg" onClick={salvarOrcamento} disabled={processando || !itens.length}>
                  <Save size={18} /> {processando ? "Salvando..." : "Salvar orçamento (F10)"}
                </Botao>
              )}
              <div className="grid grid-cols-2 gap-2">
                <Botao variante="secundario" onClick={abrirPdf} disabled={!itens.length && !orc}><FileDown size={16} /> PDF</Botao>
                <Botao className="bg-[#25D366] hover:bg-[#1ebe5b]" onClick={enviarWhatsApp} disabled={!itens.length && !orc}><MessageCircle size={16} /> WhatsApp</Botao>
              </div>
              {orc && !somenteLeitura && (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <Botao variante="secundario" onClick={() => mudarStatus("aprovado")} disabled={orc.status === "aprovado"}><CheckCircle2 size={16} /> Aprovado</Botao>
                    <Botao variante="secundario" onClick={() => confirm("Marcar orçamento como recusado?") && mudarStatus("recusado")}><XCircle size={16} /> Recusado</Botao>
                  </div>
                  {pode("admin", "gerente", "balcao") && (
                    <Botao tamanho="lg" onClick={converter}><ClipboardCheck size={18} /> Converter em venda</Botao>
                  )}
                </>
              )}
              {orc?.status === "recusado" && <Botao variante="secundario" onClick={() => mudarStatus("aberto")}>Reabrir orçamento</Botao>}
              {orc?.status === "convertido" && orc.venda_id && (
                <Link href={`/vendas/${orc.venda_id}`}><Botao variante="secundario" className="w-full"><ExternalLink size={16} /> Ver venda gerada</Botao></Link>
              )}
              {orc && <Link href={`/o/${orc.token_publico}`} target="_blank" className="text-center text-xs text-zinc-500 hover:underline">Link do cliente</Link>}
            </div>
          )}
        </div>
      </div>

      <ModalPagamento
        aberto={pagando}
        total={calc.total}
        aoFechar={() => setPagando(false)}
        aoConfirmar={finalizar}
        processando={processando}
        erro={erro}
        permiteNota={modo === "venda"}
      />

      <Modal aberto={!!vendaFinalizada} aoFechar={novaVenda} titulo="Venda finalizada">
        {vendaFinalizada && (
          <div className="flex flex-col items-center gap-4 text-center">
            <CheckCircle2 size={48} className="text-emerald-600" />
            <div>
              <div className="text-lg font-semibold">Venda nº {vendaFinalizada.venda.numero}</div>
              <div className="text-3xl font-extrabold tabular-nums">{dinheiro(vendaFinalizada.venda.total)}</div>
            </div>
            {vendaFinalizada.troco > 0 && (
              <div className="w-full rounded-lg bg-emerald-50 p-3 text-emerald-800">
                <div className="text-xs uppercase">Troco</div>
                <div className="text-3xl font-extrabold tabular-nums">{dinheiro(vendaFinalizada.troco)}</div>
              </div>
            )}
            {vendaFinalizada.venda.nota_solicitada && (
              <Aviso tipo="info">Nota fiscal solicitada: ficará pendente no módulo Fiscal para emissão.</Aviso>
            )}
            <div className="grid w-full grid-cols-2 gap-2">
              <Botao variante="secundario" onClick={() => window.open(`/imprimir/venda/${vendaFinalizada.venda.id}`, "_blank")}>
                <Printer size={16} /> Comprovante
              </Botao>
              <Botao autoFocus onClick={novaVenda}>Nova venda (Enter)</Botao>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
