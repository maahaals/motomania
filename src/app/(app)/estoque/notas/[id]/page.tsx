"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Ban, Barcode, CheckCircle2, CloudDownload, FileUp, Link2, PackagePlus, RotateCcw, Search, Undo2 } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { lerNFe } from "@/lib/nfeXml";
import { adicionarNaFila } from "@/lib/filaEtiquetas";
import { precoSugerido, STATUS_NOTA, SUGESTOES, type AcaoItem, type ItemNota, type NotaEntrada } from "@/lib/notas";
import type { Produto } from "@/lib/types";
import { cn, dataHora, dinheiro, mensagemErro, parseNumero, quantidade } from "@/lib/utils";
import { formatarDocumento } from "@/lib/vendas";
import { AreaTexto, Aviso, Botao, Campo, Cartao, Entrada, Modal, Selecao, Selo } from "@/components/ui";
import { PesquisaProdutos } from "@/components/produtos/PesquisaProdutos";
import { useGruposMarcas } from "@/components/produtos/useOpcoes";
import { usePerfil } from "@/components/shell/PerfilContext";

interface Novo {
  descricao: string;
  codigo_barras: string;
  numero_fabricante: string;
  localizacao: string;
  aplicacao: string;
  grupo_id: string;
  marca_id: string;
  unidade: string;
  preco_venda: string;
}
interface Decisao {
  acao: AcaoItem | null;
  produto_id: number | null;
  fator: string;
  preco: string;
  novo: Novo;
}
interface Parecido { id: number; descricao: string; codigo_barras: string; numero_fabricante: string | null; marca: string | null; estoque_atual: number; preco_venda: number }

const br = (n: number, casas = 2) => n.toFixed(casas).replace(".", ",");

export default function ConferenciaNota() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { pode } = usePerfil();
  const { grupos, marcas } = useGruposMarcas();
  const [nota, setNota] = useState<NotaEntrada | null>(null);
  const [itens, setItens] = useState<ItemNota[]>([]);
  const [dec, setDec] = useState<Record<number, Decisao>>({});
  const [produtos, setProdutos] = useState<Map<number, Produto>>(new Map());
  const [parecidos, setParecidos] = useState<Record<number, Parecido[]>>({});
  const [markup, setMarkup] = useState(100);
  const [cnpjLoja, setCnpjLoja] = useState("");
  const [pesquisa, setPesquisa] = useState<number | null>(null);
  const [erro, setErro] = useState("");
  const [ok, setOk] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [resultado, setResultado] = useState<{ entradas: number; novos: number; ignorados: number } | null>(null);
  const [estorno, setEstorno] = useState(false);

  const carregar = useCallback(async () => {
    const sb = supabaseBrowser();
    const [{ data: n }, { data: its }, { data: cfg }] = await Promise.all([
      sb.from("notas_entrada").select("*").eq("id", Number(id)).maybeSingle(),
      sb.from("nota_entrada_itens").select("*").eq("nota_id", Number(id)).order("n_item"),
      sb.from("configuracoes").select("cnpj, parametros").eq("id", 1).single(),
    ]);
    if (!n) return setErro("Nota não encontrada.");
    const lista = (its ?? []) as ItemNota[];
    setNota(n as NotaEntrada);
    setItens(lista);
    const mk = Number((cfg?.parametros as Record<string, unknown> | null)?.markup_padrao ?? 100);
    setMarkup(mk);
    setCnpjLoja((cfg?.cnpj ?? "").replace(/\D/g, ""));
    const ids = [...new Set(lista.map((i) => i.produto_id).filter(Boolean))] as number[];
    if (ids.length) {
      const { data: ps } = await sb.from("vw_produtos").select("*").in("id", ids);
      setProdutos(new Map(((ps ?? []) as Produto[]).map((p) => [p.id, p])));
    }
    setDec(Object.fromEntries(lista.map((i) => {
      const custoUn = Number(i.custo_total) / Number(i.quantidade);
      return [i.id, {
        acao: i.acao, produto_id: i.produto_id, fator: br(Number(i.fator_conversao), Number(i.fator_conversao) % 1 ? 4 : 0), preco: "",
        novo: {
          descricao: i.descricao, codigo_barras: i.ean ?? "", numero_fabricante: i.codigo_fornecedor, localizacao: "", aplicacao: "",
          grupo_id: "", marca_id: "", unidade: i.unidade ?? "UN", preco_venda: br(precoSugerido(custoUn, mk)),
        },
      }];
    })));
    // Parecidos para itens ainda sem vínculo
    if ((n as NotaEntrada).status === "pendente") {
      const sem = lista.filter((i) => !i.produto_id);
      const res = await Promise.all(sem.map((i) => sb.rpc("produtos_parecidos", { p_texto: i.descricao, p_limite: 3 })));
      setParecidos(Object.fromEntries(sem.map((i, k) => [i.id, (res[k].data ?? []) as Parecido[]])));
    }
  }, [id]);
  useEffect(() => { carregar(); }, [carregar]);

  const setD = (itemId: number, p: Partial<Decisao>) => setDec((d) => ({ ...d, [itemId]: { ...d[itemId], ...p } }));
  const setNovo = (itemId: number, campo: keyof Novo, v: string) => setDec((d) => ({ ...d, [itemId]: { ...d[itemId], novo: { ...d[itemId].novo, [campo]: v } } }));

  function vincular(itemId: number, p: Produto | Parecido) {
    setProdutos((m) => {
      if (m.has(p.id) && "estoque_disponivel" in (m.get(p.id) as object)) return m;
      const n = new Map(m);
      n.set(p.id, p as Produto);
      return n;
    });
    if (!("custo_medio" in p)) {
      supabaseBrowser().from("vw_produtos").select("*").eq("id", p.id).single().then(({ data }) => {
        if (data) setProdutos((m) => new Map(m).set(p.id, data as Produto));
      });
    }
    setD(itemId, { acao: "vincular", produto_id: p.id });
  }

  const pendentes = itens.filter((i) => {
    const d = dec[i.id];
    return !d?.acao || (d.acao === "vincular" && !d.produto_id) || (d.acao === "novo" && !d.novo.descricao.trim());
  });

  const resumo = useMemo(() => {
    const c = { vincular: 0, novo: 0, ignorar: 0 };
    Object.values(dec).forEach((d) => d.acao && c[d.acao]++);
    return c;
  }, [dec]);

  async function confirmar() {
    if (!nota) return;
    setErro("");
    if (pendentes.length) return setErro(`Falta decidir ${pendentes.length} item(ns): vincular a um produto da loja, cadastrar como novo ou ignorar.`);
    const fatores = itens.find((i) => !(parseNumero(dec[i.id].fator) > 0) && dec[i.id].acao !== "ignorar");
    if (fatores) return setErro(`Fator de conversão inválido no item ${fatores.n_item}.`);
    setOcupado(true);
    const payload = itens.map((i) => {
      const d = dec[i.id];
      return {
        id: i.id, acao: d.acao, produto_id: d.produto_id, fator: parseNumero(d.fator),
        preco_venda: d.acao === "vincular" && d.preco.trim() ? parseNumero(d.preco) : null,
        novo: d.acao === "novo" ? {
          ...d.novo, preco_venda: parseNumero(d.novo.preco_venda), grupo_id: d.novo.grupo_id || null, marca_id: d.novo.marca_id || null,
          codigo_barras: d.novo.codigo_barras.trim() || null,
        } : null,
      };
    });
    const { data, error } = await supabaseBrowser().rpc("importar_nota_entrada", { p_id: nota.id, p_itens: payload });
    setOcupado(false);
    if (error) return setErro(mensagemErro(error));
    setResultado(data as { entradas: number; novos: number; ignorados: number });
    await carregar();
  }

  async function etiquetas() {
    const { data } = await supabaseBrowser().from("nota_entrada_itens").select("produto_id, quantidade, fator_conversao")
      .eq("nota_id", Number(id)).not("produto_id", "is", null).neq("acao", "ignorar");
    (data ?? []).forEach((i) => adicionarNaFila(Number(i.produto_id), Math.max(1, Math.round(Number(i.quantidade) * Number(i.fator_conversao)))));
    router.push("/estoque/etiquetas");
  }

  async function baixarSefaz() {
    setErro(""); setOk(""); setOcupado(true);
    try {
      const r = await fetch(`/api/notas/${id}/baixar`, { method: "POST" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.erro ?? "Falha ao baixar o XML.");
      await carregar();
    } catch (e) {
      setErro(mensagemErro(e));
    } finally {
      setOcupado(false);
    }
  }

  async function importarArquivo(f: File | undefined) {
    if (!f || !nota) return;
    setErro(""); setOcupado(true);
    try {
      const lida = lerNFe(await f.text());
      if (lida.nota.chave !== nota.chave) throw new Error("Este XML é de outra nota (chave diferente).");
      const { error } = await supabaseBrowser().rpc("registrar_nota_entrada", { p_nota: lida.nota, p_itens: lida.itens });
      if (error) throw error;
      await carregar();
    } catch (e) {
      setErro(mensagemErro(e));
    } finally {
      setOcupado(false);
    }
  }

  async function ignorar(sim: boolean) {
    if (!nota) return;
    if (sim && !confirm("Ignorar esta nota? Ela não entrará no estoque (ex.: material de uso e consumo).")) return;
    const { error } = await supabaseBrowser().rpc("ignorar_nota_entrada", { p_id: nota.id, p_ignorar: sim });
    if (error) return setErro(mensagemErro(error));
    carregar();
  }

  if (!nota) return <div className="p-6 text-zinc-500">{erro || "Carregando..."}</div>;
  const conferindo = nota.status === "pendente" && !resultado;
  const outroDestino = !!cnpjLoja && !!nota.destinatario_cnpj && nota.destinatario_cnpj !== cnpjLoja;

  return (
    <div className="mx-auto flex max-w-[1400px] flex-col gap-4 pb-24">
      <Link href="/estoque/notas" className="inline-flex items-center gap-1 text-sm text-zinc-600 hover:text-zinc-900"><ArrowLeft size={14} /> Notas de entrada</Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">NF-e nº {nota.numero}{nota.serie != null ? ` série ${nota.serie}` : ""}</h1>
        <Selo cor={STATUS_NOTA[nota.status].cor}>{STATUS_NOTA[nota.status].rotulo}</Selo>
        {nota.situacao_sefaz && nota.situacao_sefaz !== "autorizada" && <Selo cor="vermelho">{nota.situacao_sefaz} na SEFAZ</Selo>}
      </div>

      <Cartao>
        <div className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div><div className="text-xs uppercase text-zinc-500">Fornecedor</div><div className="font-semibold">{nota.emitente_nome}</div><div className="text-zinc-500">{formatarDocumento(nota.emitente_cnpj)}</div></div>
          <div><div className="text-xs uppercase text-zinc-500">Emissão</div><div>{dataHora(nota.emissao)}</div><div className="text-zinc-500">{nota.natureza_operacao}</div></div>
          <div className="text-zinc-600">
            <div className="text-xs uppercase text-zinc-500">Totais</div>
            <div>Produtos {dinheiro(nota.valor_produtos)}{Number(nota.valor_desconto) > 0 && ` · desc. ${dinheiro(nota.valor_desconto)}`}</div>
            <div>{[Number(nota.valor_frete) > 0 && `frete ${dinheiro(nota.valor_frete)}`, Number(nota.valor_ipi) > 0 && `IPI ${dinheiro(nota.valor_ipi)}`, Number(nota.valor_icms_st) > 0 && `ST ${dinheiro(nota.valor_icms_st)}`, Number(nota.valor_outros) > 0 && `outros ${dinheiro(nota.valor_outros)}`].filter(Boolean).join(" · ")}</div>
          </div>
          <div className="text-right"><div className="text-xs uppercase text-zinc-500">Valor da nota</div><div className="text-2xl font-bold">{dinheiro(nota.valor_total)}</div></div>
        </div>
        <div className="mt-2 break-all font-mono text-[11px] text-zinc-500">Chave {nota.chave}</div>
      </Cartao>

      {outroDestino && <Aviso>Atenção: esta nota foi emitida para outro CNPJ ({formatarDocumento(nota.destinatario_cnpj)}), não para a loja.</Aviso>}
      {nota.observacoes && <Aviso tipo="info"><span className="whitespace-pre-line">{nota.observacoes}</span></Aviso>}

      {nota.status === "resumo" && (
        <Cartao titulo="Falta baixar o XML desta nota">
          <p className="mb-3 text-sm text-zinc-600">A SEFAZ só libera os itens depois que a loja registra a ciência da operação. O sistema faz isso e baixa o XML.</p>
          <div className="flex flex-wrap gap-2">
            <Botao onClick={baixarSefaz} disabled={ocupado}><CloudDownload size={16} /> {ocupado ? "Baixando..." : "Baixar XML da SEFAZ"}</Botao>
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-zinc-300 px-3 py-2 text-sm hover:bg-zinc-50">
              <FileUp size={16} /> Tenho o arquivo XML
              <input type="file" accept=".xml" hidden onChange={(e) => importarArquivo(e.target.files?.[0])} />
            </label>
            <Botao variante="fantasma" onClick={() => ignorar(true)}><Ban size={16} /> Ignorar nota</Botao>
          </div>
        </Cartao>
      )}

      {resultado && (
        <Aviso tipo="ok">
          Entrada concluída: {resultado.entradas} item(ns) somados ao estoque{resultado.novos ? `, ${resultado.novos} produto(s) novo(s) cadastrado(s)` : ""}{resultado.ignorados ? `, ${resultado.ignorados} ignorado(s)` : ""}.
        </Aviso>
      )}
      {erro && <Aviso><span className="whitespace-pre-line">{erro}</span></Aviso>}
      <Aviso tipo="ok">{ok}</Aviso>

      {nota.status !== "resumo" && (
        <div className="flex flex-col gap-3">
          {itens.map((i) => {
            const d = dec[i.id];
            if (!d) return null;
            const fator = parseNumero(d.fator) || 1;
            const qtdEstoque = Number(i.quantidade) * fator;
            const custoUn = Number(i.custo_total) / qtdEstoque;
            const p = d.produto_id ? produtos.get(d.produto_id) : undefined;
            const falta = conferindo && pendentes.includes(i);
            return (
              <div key={i.id} className={cn("rounded-lg border bg-white p-4 shadow-sm", falta ? "border-amber-300" : "border-zinc-200", d.acao === "ignorar" && "opacity-70")}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-semibold"><span className="text-zinc-400">#{i.n_item}</span> {i.descricao}</div>
                    <div className="text-xs text-zinc-500">
                      Cód. fornecedor <b>{i.codigo_fornecedor}</b>{i.ean && <> · EAN {i.ean}</>}{i.ncm && <> · NCM {i.ncm}</>}{i.cfop && <> · CFOP {i.cfop}</>}
                    </div>
                  </div>
                  <div className="text-right text-sm">
                    <div>{quantidade(i.quantidade)} {i.unidade} × {dinheiro(i.valor_unitario)} = <b>{dinheiro(i.valor_total)}</b></div>
                    <div className="text-xs text-zinc-500">custo com frete/impostos: {dinheiro(i.custo_total)}</div>
                  </div>
                </div>

                {conferindo ? (
                  <div className="mt-3 flex flex-col gap-3 border-t pt-3">
                    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={`Decisão do item ${i.n_item}`}>
                      {([["vincular", "Produto já cadastrado", <Link2 key="l" size={15} />], ["novo", "Cadastrar como novo", <PackagePlus key="n" size={15} />], ["ignorar", "Ignorar item", <Ban key="i" size={15} />]] as const).map(([a, r, ic]) => (
                        <button key={a} role="radio" aria-checked={d.acao === a} onClick={() => setD(i.id, { acao: a })}
                          className={cn("inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm",
                            d.acao === a ? "border-chama-600 bg-chama-50 font-semibold text-chama-700" : "border-zinc-300 text-zinc-600 hover:bg-zinc-50")}>
                          {ic} {r}
                        </button>
                      ))}
                      {i.sugestao && d.acao === "vincular" && d.produto_id === i.produto_id && <Selo cor="verde">{SUGESTOES[i.sugestao]}</Selo>}
                    </div>

                    {d.acao === "vincular" && (
                      <div className="grid gap-3 lg:grid-cols-[1fr_auto]">
                        <div>
                          {p ? (
                            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-zinc-50 p-2 text-sm">
                              <div>
                                <div className="font-semibold">{p.descricao}</div>
                                <div className="text-xs text-zinc-500">{p.codigo_barras}{p.numero_fabricante && ` · fab. ${p.numero_fabricante}`}{p.marca && ` · ${p.marca}`} · estoque {quantidade(p.estoque_atual)} {p.unidade} · venda {dinheiro(p.preco_venda)}{p.custo_medio != null && ` · custo ${dinheiro(p.custo_medio)}`}</div>
                              </div>
                              <Botao variante="secundario" tamanho="sm" onClick={() => setPesquisa(i.id)}><Search size={14} /> Trocar</Botao>
                            </div>
                          ) : (
                            <div className="flex flex-col gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <Botao tamanho="sm" onClick={() => setPesquisa(i.id)}><Search size={14} /> Pesquisar produto da loja</Botao>
                                {!!parecidos[i.id]?.length && <span className="text-xs text-zinc-500">Parecidos:</span>}
                                {(parecidos[i.id] ?? []).map((x) => (
                                  <button key={x.id} onClick={() => vincular(i.id, x)} className="rounded-md border border-dashed border-zinc-400 px-2 py-1 text-left text-xs hover:border-chama-600 hover:bg-chama-50">
                                    {x.descricao} <span className="text-zinc-500">({quantidade(x.estoque_atual)} un · {dinheiro(x.preco_venda)})</span>
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                        <div className="grid grid-cols-2 gap-2 lg:w-[360px]">
                          <Campo rotulo={`1 ${i.unidade ?? "un"} = quantas unidades?`}>
                            <Entrada className="h-9 text-right" value={d.fator} onChange={(e) => setD(i.id, { fator: e.target.value })} aria-label={`Fator do item ${i.n_item}`} />
                          </Campo>
                          <Campo rotulo="Novo preço de venda" dica={`sugerido ${dinheiro(precoSugerido(custoUn, markup))}`}>
                            <Entrada className="h-9 text-right" value={d.preco} placeholder={p ? `manter ${br(Number(p.preco_venda))}` : ""} onChange={(e) => setD(i.id, { preco: e.target.value })} aria-label={`Preço do item ${i.n_item}`} />
                          </Campo>
                          <div className="col-span-2 text-xs text-zinc-600">Entram <b>{quantidade(qtdEstoque)}</b> no estoque a <b>{dinheiro(custoUn)}</b> cada.</div>
                        </div>
                      </div>
                    )}

                    {d.acao === "novo" && (
                      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-6">
                        <Campo rotulo="Descrição na loja" className="lg:col-span-3"><Entrada className="h-9" value={d.novo.descricao} onChange={(e) => setNovo(i.id, "descricao", e.target.value)} /></Campo>
                        <Campo rotulo="Código de barras" dica="vazio = gerar código interno"><Entrada className="h-9" value={d.novo.codigo_barras} onChange={(e) => setNovo(i.id, "codigo_barras", e.target.value)} /></Campo>
                        <Campo rotulo="Nº fabricante"><Entrada className="h-9" value={d.novo.numero_fabricante} onChange={(e) => setNovo(i.id, "numero_fabricante", e.target.value)} /></Campo>
                        <Campo rotulo="Localização"><Entrada className="h-9" value={d.novo.localizacao} onChange={(e) => setNovo(i.id, "localizacao", e.target.value.toUpperCase())} placeholder="P4B1" /></Campo>
                        <Campo rotulo="Grupo">
                          <Selecao className="h-9" value={d.novo.grupo_id} onChange={(e) => setNovo(i.id, "grupo_id", e.target.value)}>
                            <option value="">—</option>{grupos.map((g) => <option key={g.id} value={g.id}>{g.nome}</option>)}
                          </Selecao>
                        </Campo>
                        <Campo rotulo="Marca">
                          <Selecao className="h-9" value={d.novo.marca_id} onChange={(e) => setNovo(i.id, "marca_id", e.target.value)}>
                            <option value="">—</option>{marcas.map((g) => <option key={g.id} value={g.id}>{g.nome}</option>)}
                          </Selecao>
                        </Campo>
                        <Campo rotulo="Utilização (motos)" className="lg:col-span-2"><Entrada className="h-9" value={d.novo.aplicacao} onChange={(e) => setNovo(i.id, "aplicacao", e.target.value)} /></Campo>
                        <Campo rotulo="Unidade"><Entrada className="h-9" value={d.novo.unidade} onChange={(e) => setNovo(i.id, "unidade", e.target.value.toUpperCase())} /></Campo>
                        <Campo rotulo={`1 ${i.unidade ?? "un"} = quantas un.?`}><Entrada className="h-9 text-right" value={d.fator} onChange={(e) => setD(i.id, { fator: e.target.value })} /></Campo>
                        <Campo rotulo="Preço de venda" dica={`custo ${dinheiro(custoUn)} · margem ${markup}%`}>
                          <Entrada className="h-9 text-right" value={d.novo.preco_venda} onChange={(e) => setNovo(i.id, "preco_venda", e.target.value)} aria-label={`Preço de venda do novo item ${i.n_item}`} />
                        </Campo>
                      </div>
                    )}
                    {d.acao === "ignorar" && <p className="text-sm text-zinc-500">Este item não entra no estoque (ex.: brinde, material de uso e consumo).</p>}
                  </div>
                ) : (
                  <div className="mt-2 border-t pt-2 text-sm">
                    {i.acao === "ignorar" ? <span className="text-zinc-500">Ignorado</span> : p ? (
                      <span>→ <Link href={`/estoque/produtos/${p.id}`} className="font-medium text-chama-700 hover:underline">{p.descricao}</Link> <span className="text-zinc-500">({quantidade(Number(i.quantidade) * Number(i.fator_conversao))} un · estoque atual {quantidade(p.estoque_atual)})</span></span>
                    ) : <span className="text-zinc-400">—</span>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Barra de ações */}
      <div className="fixed bottom-0 left-0 right-0 z-20 border-t border-zinc-200 bg-white/95 px-4 py-3 backdrop-blur lg:left-64">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-3">
          {conferindo ? (
            <>
              <div className="text-sm text-zinc-600">
                {resumo.vincular} vinculado(s) · {resumo.novo} novo(s) · {resumo.ignorar} ignorado(s)
                {pendentes.length > 0 && <b className="ml-2 text-amber-700">{pendentes.length} sem decisão</b>}
              </div>
              <div className="flex gap-2">
                <Botao variante="fantasma" onClick={() => ignorar(true)}><Ban size={16} /> Ignorar nota</Botao>
                <Botao onClick={confirmar} disabled={ocupado || pendentes.length > 0}><CheckCircle2 size={16} /> {ocupado ? "Lançando..." : "Confirmar entrada no estoque"}</Botao>
              </div>
            </>
          ) : nota.status === "importada" ? (
            <>
              <div className="text-sm text-zinc-600">Importada em {dataHora(nota.importada_em)}.</div>
              <div className="flex gap-2">
                {pode("admin", "gerente") && <Botao variante="fantasma" onClick={() => setEstorno(true)}><Undo2 size={16} /> Estornar entrada</Botao>}
                <Botao onClick={etiquetas}><Barcode size={16} /> Etiquetas destes produtos</Botao>
              </div>
            </>
          ) : nota.status === "ignorada" ? (
            <>
              <div className="text-sm text-zinc-600">Nota ignorada: não entrou no estoque.</div>
              <Botao variante="secundario" onClick={() => ignorar(false)}><RotateCcw size={16} /> Voltar para conferência</Botao>
            </>
          ) : <div />}
        </div>
      </div>

      <Modal aberto={pesquisa != null} aoFechar={() => setPesquisa(null)} titulo="Vincular ao produto da loja" largura="max-w-6xl">
        {pesquisa != null && (
          <>
            <p className="mb-2 text-sm text-zinc-600">Item da nota: <b>{itens.find((x) => x.id === pesquisa)?.descricao}</b>. Dê Enter ou duplo clique no produto.</p>
            <PesquisaProdutos mostrarCusto aoEscolher={(p) => { vincular(pesquisa, p); setPesquisa(null); }} />
          </>
        )}
      </Modal>

      <ModalEstorno aberto={estorno} aoFechar={() => setEstorno(false)} aoConfirmar={async (motivo) => {
        const { error } = await supabaseBrowser().rpc("estornar_nota_entrada", { p_id: nota.id, p_motivo: motivo });
        if (error) return mensagemErro(error);
        setEstorno(false); setResultado(null); setOk("Entrada estornada. Corrija a conferência e confirme de novo.");
        await carregar();
        return null;
      }} />
    </div>
  );
}

function ModalEstorno({ aberto, aoFechar, aoConfirmar }: { aberto: boolean; aoFechar: () => void; aoConfirmar: (m: string) => Promise<string | null> }) {
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => { if (aberto) { setMotivo(""); setErro(""); } }, [aberto]);
  return (
    <Modal aberto={aberto} aoFechar={aoFechar} titulo="Estornar entrada da nota">
      <form className="flex flex-col gap-3" onSubmit={async (e) => {
        e.preventDefault(); setOcupado(true); setErro((await aoConfirmar(motivo)) ?? ""); setOcupado(false);
      }}>
        <p className="text-sm text-zinc-600">As quantidades desta nota saem do estoque e ela volta para conferência. Os produtos cadastrados pela nota continuam no cadastro.</p>
        <Campo rotulo="Motivo"><AreaTexto autoFocus rows={3} required value={motivo} onChange={(e) => setMotivo(e.target.value)} /></Campo>
        <Aviso>{erro}</Aviso>
        <Botao variante="perigo" type="submit" disabled={ocupado || !motivo.trim()}>{ocupado ? "Estornando..." : "Confirmar estorno"}</Botao>
      </form>
    </Modal>
  );
}
