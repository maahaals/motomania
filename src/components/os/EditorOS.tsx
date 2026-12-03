"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Ban, Bike, CheckCircle2, ClipboardList, FileText, HandCoins, History, MessageCircle, PackageCheck, Plus, Printer, Save, Trash2, Wrench,
} from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { NotasFiscais } from "@/components/fiscal/NotasFiscais";
import type { Cliente, FormaPagamento, Pagamento, Produto } from "@/lib/types";
import { cn, dataHora, dinheiro, mensagemErro, parseNumero, quantidade } from "@/lib/utils";
import { FORMAS, linkWhatsApp } from "@/lib/vendas";
import {
  COBRANCAS, formatarPlaca, mensagemOS, PRIORIDADES, STATUS_OS,
  type Cobranca, type OrdemServico, type Prioridade, type ServicoPadrao, type StatusOS, type Tecnico, type Veiculo,
} from "@/lib/os";
import type { OSCarregada } from "@/lib/osServer";
import { AreaTexto, Aviso, Botao, Campo, Cartao, Entrada, Modal, Selecao, Selo, Tecla } from "@/components/ui";
import { SeletorCliente } from "@/components/clientes/SeletorCliente";
import { usePerfil } from "@/components/shell/PerfilContext";
import { EntradaItem, type EntradaItemRef } from "@/components/vendas/EntradaItem";
import { ModalPagamento } from "@/components/vendas/ModalPagamento";

type Aba = "veiculo" | "mao" | "pecas" | "laudo" | "historico";

interface LinhaServico {
  servico_id: number | null;
  descricao: string;
  cobranca: Cobranca;
  data: string;
  quantidade: string;
  hora_termino: string;
  valor: string;
  desconto: string;
  tecnico_id: string;
}

interface LinhaPeca {
  produto_id: number;
  descricao: string;
  numero_fabricante: string | null;
  codigo_barras: string | null;
  localizacao: string | null;
  unidade: string;
  preco: number;
  disponivel: number | null;
  quantidade: string;
  desconto: string;
  tecnico_id: string;
  nova: boolean;
}

interface DadosVeiculo {
  modelo: string;
  ano: string;
  marca: string;
  placa: string;
  chassi: string;
  cor: string;
  km: string;
}

const hojeISO = () => new Date().toLocaleDateString("sv-SE");
const num2 = (n: number | null | undefined) => (n ? Number(n).toFixed(2).replace(".", ",") : "");
const r2 = (n: number) => Math.round(n * 100) / 100;

/** ISO -> valor de <input type="datetime-local"> no fuso do computador */
function paraLocal(iso: string | null | undefined) {
  if (!iso) return "";
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
const deLocal = (v: string) => (v ? new Date(v).toISOString() : null);

/** "10%" => percentual sobre a base; "5,50" => valor */
function valorDesconto(txt: string, base: number) {
  const t = (txt ?? "").trim();
  if (!t) return 0;
  if (t.endsWith("%")) return Math.round(base * parseNumero(t.slice(0, -1))) / 100;
  return r2(parseNumero(t));
}

const PROXIMOS: Record<StatusOS, StatusOS[]> = {
  aguardando_autorizacao: ["em_andamento"],
  em_andamento: ["aguardando_peca", "pronta"],
  aguardando_peca: ["em_andamento", "pronta"],
  pronta: ["em_andamento"],
  entregue: [],
  cancelada: [],
};

export function EditorOS({ dados, recemAberta }: { dados?: OSCarregada; recemAberta?: boolean }) {
  const router = useRouter();
  const { pode } = usePerfil();
  const podeCaixa = pode("admin", "gerente", "balcao");

  const [os, setOs] = useState<OrdemServico | null>(dados?.os ?? null);
  const [aba, setAba] = useState<Aba>("veiculo");
  const [cliente, setCliente] = useState<Cliente | null>(dados?.cliente ?? null);
  const [statusInicial, setStatusInicial] = useState<StatusOS>("aguardando_autorizacao");
  const [prioridade, setPrioridade] = useState<Prioridade>(dados?.os.prioridade ?? "normal");
  const [tecnicoId, setTecnicoId] = useState(dados?.os.tecnico_id ? String(dados.os.tecnico_id) : "");
  const [entradaEm, setEntradaEm] = useState(paraLocal(dados?.os.entrada_em ?? new Date().toISOString()));
  const [prontoPrevisao, setProntoPrevisao] = useState(paraLocal(dados?.os.pronto_previsao));
  const [garantiaAte, setGarantiaAte] = useState(dados?.os.garantia_ate ?? "");
  const [veiculoId, setVeiculoId] = useState<number | null>(dados?.os.veiculo_id ?? null);
  const [veiculo, setVeiculo] = useState<DadosVeiculo>({
    modelo: dados?.os.veiculo_modelo ?? "", ano: dados?.os.veiculo_ano ?? "", marca: dados?.os.veiculo_marca ?? "",
    placa: formatarPlaca(dados?.os.veiculo_placa), chassi: dados?.os.veiculo_chassi ?? "", cor: dados?.os.veiculo_cor ?? "",
    km: dados?.os.veiculo_km != null ? String(dados.os.veiculo_km) : "",
  });
  const [acessorios, setAcessorios] = useState(dados?.os.acessorios ?? "");
  const [observacoes, setObservacoes] = useState(dados?.os.observacoes ?? "");
  const [defeito, setDefeito] = useState(dados?.os.defeito ?? "");
  const [laudo, setLaudo] = useState(dados?.os.laudo ?? "");
  const [deslocamento, setDeslocamento] = useState(num2(dados?.os.deslocamento));
  const [guincho, setGuincho] = useState(num2(dados?.os.guincho));
  const [outros, setOutros] = useState(num2(dados?.os.outros));
  const [desconto, setDesconto] = useState(num2(dados?.os.desconto));
  const [servicos, setServicos] = useState<LinhaServico[]>(() =>
    (dados?.servicos ?? []).map((s) => ({
      servico_id: s.servico_id, descricao: s.descricao, cobranca: s.cobranca, data: s.data,
      quantidade: String(Number(s.quantidade)).replace(".", ","), hora_termino: s.hora_termino?.slice(0, 5) ?? "",
      valor: num2(s.valor_unitario) || "0", desconto: num2(s.desconto), tecnico_id: String(s.tecnico_id),
    })),
  );
  const [pecas, setPecas] = useState<LinhaPeca[]>(() =>
    (dados?.pecas ?? []).map((p) => ({
      produto_id: p.produto_id, descricao: p.descricao, numero_fabricante: p.numero_fabricante, codigo_barras: p.codigo_barras,
      localizacao: null, unidade: p.unidade, preco: Number(p.preco_unitario), disponivel: null,
      quantidade: String(Number(p.quantidade)).replace(".", ","), desconto: num2(p.desconto), tecnico_id: String(p.tecnico_id), nova: false,
    })),
  );

  const [tecnicos, setTecnicos] = useState<Tecnico[] | null>(null);
  const [padroes, setPadroes] = useState<ServicoPadrao[]>([]);
  const [veiculos, setVeiculos] = useState<Veiculo[]>([]);
  const [alterado, setAlterado] = useState(false);
  const [erro, setErro] = useState("");
  const [ok, setOk] = useState(recemAberta && dados ? `O.S. nº ${dados.os.numero} aberta.` : "");
  const [processando, setProcessando] = useState(false);
  const [modal, setModal] = useState<"adiantamento" | "entrega" | "cancelar" | null>(null);
  const entrada = useRef<EntradaItemRef>(null);

  const encerrada = !!os && (os.status === "entregue" || os.status === "cancelada");
  const mudar = useCallback(() => { setAlterado(true); setOk(""); }, []);

  // Situação, totais e adiantamento atualizados pelo servidor (router.refresh)
  useEffect(() => {
    if (dados?.os) setOs(dados.os);
  }, [dados?.os]);

  // Cadastros auxiliares
  useEffect(() => {
    const sb = supabaseBrowser();
    sb.from("tecnicos").select("*").order("nome").then(({ data }) => setTecnicos((data ?? []) as Tecnico[]));
    sb.from("servicos").select("*").eq("ativo", true).order("descricao").then(({ data }) => setPadroes((data ?? []) as ServicoPadrao[]));
  }, []);

  // Motos já cadastradas do cliente
  useEffect(() => {
    if (!cliente) return setVeiculos([]);
    supabaseBrowser().from("veiculos").select("*").eq("cliente_id", cliente.id).order("updated_at", { ascending: false })
      .then(({ data }) => setVeiculos((data ?? []) as Veiculo[]));
  }, [cliente]);

  // Localização e disponível das peças já lançadas
  const idsPecas = useMemo(() => (dados?.pecas ?? []).map((p) => p.produto_id).join(","), [dados]);
  useEffect(() => {
    if (!idsPecas) return;
    supabaseBrowser().from("vw_produtos").select("id, localizacao, estoque_disponivel").in("id", idsPecas.split(",").map(Number))
      .then(({ data }) => {
        const m = new Map(((data ?? []) as { id: number; localizacao: string | null; estoque_disponivel: number }[]).map((p) => [p.id, p]));
        setPecas((l) => l.map((x) => (m.has(x.produto_id) ? { ...x, localizacao: m.get(x.produto_id)!.localizacao, disponivel: Number(m.get(x.produto_id)!.estoque_disponivel) } : x)));
      });
  }, [idsPecas]);

  // Aviso ao sair com alterações não gravadas
  useEffect(() => {
    if (!alterado) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [alterado]);

  const tecnicoPadrao = tecnicoId || (tecnicos?.length === 1 ? String(tecnicos[0].id) : "");
  const tecnicosAtivos = (tecnicos ?? []).filter((t) => t.ativo || [tecnicoId, ...servicos.map((s) => s.tecnico_id), ...pecas.map((p) => p.tecnico_id)].includes(String(t.id)));

  // --------------------------------------------------------------- Cálculo
  const calc = useMemo(() => {
    const ls = servicos.map((s) => {
      const qtd = parseNumero(s.quantidade);
      const bruto = r2(parseNumero(s.valor) * qtd);
      const desc = Math.min(valorDesconto(s.desconto, bruto), bruto);
      return { qtd, bruto, desc, total: r2(bruto - desc) };
    });
    const lp = pecas.map((p) => {
      const qtd = parseNumero(p.quantidade);
      const bruto = r2(p.preco * qtd);
      const desc = Math.min(valorDesconto(p.desconto, bruto), bruto);
      return { qtd, bruto, desc, total: r2(bruto - desc) };
    });
    const mo = r2(ls.reduce((a, l) => a + l.bruto, 0));
    const pc = r2(lp.reduce((a, l) => a + l.bruto, 0));
    const extras = r2(parseNumero(deslocamento) + parseNumero(guincho) + parseNumero(outros));
    const descItens = r2(ls.reduce((a, l) => a + l.desc, 0) + lp.reduce((a, l) => a + l.desc, 0));
    const descGeral = valorDesconto(desconto, mo + pc + extras - descItens);
    const total = r2(mo + pc + extras - descItens - descGeral);
    const adiantamento = Number(os?.adiantamento ?? 0);
    return { ls, lp, mo, pc, extras, descItens, descGeral, total, adiantamento, restante: r2(total - adiantamento) };
  }, [servicos, pecas, deslocamento, guincho, outros, desconto, os]);

  // ---------------------------------------------------------------- Itens
  const adicionarPeca = useCallback((p: Produto, qtd: number) => {
    setErro("");
    setAba("pecas");
    setPecas((l) => {
      const i = l.findIndex((x) => x.produto_id === p.id);
      if (i >= 0) {
        const n = [...l];
        n[i] = { ...n[i], quantidade: String(parseNumero(n[i].quantidade) + qtd).replace(".", ","), disponivel: Number(p.estoque_disponivel) };
        return n;
      }
      return [...l, {
        produto_id: p.id, descricao: p.descricao, numero_fabricante: p.numero_fabricante, codigo_barras: p.codigo_barras,
        localizacao: p.localizacao, unidade: p.unidade, preco: Number(p.preco_venda), disponivel: Number(p.estoque_disponivel),
        quantidade: String(qtd).replace(".", ","), desconto: "", tecnico_id: tecnicoPadrao, nova: true,
      }];
    });
    mudar();
  }, [mudar, tecnicoPadrao]);

  function adicionarServico(padrao?: ServicoPadrao) {
    setServicos((l) => [...l, {
      servico_id: padrao?.id ?? null, descricao: padrao?.descricao ?? "", cobranca: padrao?.cobranca ?? "servico", data: hojeISO(),
      quantidade: padrao?.cobranca === "hora" && padrao.tempo_estimado ? String(padrao.tempo_estimado).replace(".", ",") : "1",
      hora_termino: "", valor: padrao ? num2(padrao.valor) || "0" : "", desconto: "", tecnico_id: tecnicoPadrao,
    }]);
    mudar();
  }

  const setServ = (k: number, campo: keyof LinhaServico, v: string) => { setServicos((l) => l.map((x, j) => (j === k ? { ...x, [campo]: v } : x))); mudar(); };
  const setPeca = (k: number, campo: "quantidade" | "desconto" | "tecnico_id", v: string) => { setPecas((l) => l.map((x, j) => (j === k ? { ...x, [campo]: v } : x))); mudar(); };
  const setVei = (campo: keyof DadosVeiculo, v: string) => { setVeiculo((x) => ({ ...x, [campo]: v })); mudar(); };

  function escolherVeiculo(id: string) {
    const v = veiculos.find((x) => String(x.id) === id);
    setVeiculoId(v?.id ?? null);
    setVeiculo(v
      ? { modelo: v.modelo, ano: v.ano ?? "", marca: v.marca ?? "", placa: formatarPlaca(v.placa), chassi: v.chassi ?? "", cor: v.cor ?? "", km: v.km != null ? String(v.km) : "" }
      : { modelo: "", ano: "", marca: "", placa: "", chassi: "", cor: "", km: "" });
    mudar();
  }

  // ---------------------------------------------------------------- Gravar
  function validar(): boolean {
    setErro("");
    if (!cliente) return setErro("Selecione o cliente da O.S."), false;
    const sTec = servicos.findIndex((s) => !s.tecnico_id);
    if (sTec >= 0) return setAba("mao"), setErro(`Informe o técnico do serviço "${servicos[sTec].descricao || sTec + 1}".`), false;
    const sDesc = servicos.findIndex((s) => !s.descricao.trim());
    if (sDesc >= 0) return setAba("mao"), setErro(`Informe a descrição do serviço da linha ${sDesc + 1}.`), false;
    const sQtd = calc.ls.findIndex((l) => !(l.qtd > 0));
    if (sQtd >= 0) return setAba("mao"), setErro(`Quantidade/horas inválida no serviço "${servicos[sQtd].descricao}".`), false;
    const pTec = pecas.findIndex((p) => !p.tecnico_id);
    if (pTec >= 0) return setAba("pecas"), setErro(`Informe o técnico da peça "${pecas[pTec].descricao}".`), false;
    const pQtd = calc.lp.findIndex((l) => !(l.qtd > 0));
    if (pQtd >= 0) return setAba("pecas"), setErro(`Quantidade inválida em "${pecas[pQtd].descricao}".`), false;
    if (calc.total < 0) return setErro("Os descontos são maiores que o total."), false;
    return true;
  }

  async function salvar(): Promise<OrdemServico | null> {
    if (encerrada) return os;
    if (!validar()) return null;
    setProcessando(true);
    const { data, error } = await supabaseBrowser().rpc("salvar_os", {
      p_id: os?.id ?? null,
      p_dados: {
        cliente_id: cliente!.id,
        status: os ? null : statusInicial,
        prioridade,
        tecnico_id: tecnicoId || null,
        entrada_em: deLocal(entradaEm),
        pronto_previsao: deLocal(prontoPrevisao),
        garantia_ate: garantiaAte || null,
        veiculo_id: veiculoId,
        veiculo: { ...veiculo, placa: veiculo.placa.replace(/[^A-Za-z0-9]/g, "") },
        acessorios, observacoes, defeito, laudo,
        deslocamento: parseNumero(deslocamento), guincho: parseNumero(guincho), outros: parseNumero(outros),
        desconto: calc.descGeral,
      },
      p_servicos: servicos.map((s, k) => ({
        servico_id: s.servico_id, descricao: s.descricao, cobranca: s.cobranca, data: s.data || hojeISO(),
        quantidade: calc.ls[k].qtd, hora_termino: s.hora_termino || null, valor_unitario: parseNumero(s.valor),
        desconto: calc.ls[k].desc, tecnico_id: Number(s.tecnico_id),
      })),
      p_pecas: pecas.map((p, k) => ({ produto_id: p.produto_id, quantidade: calc.lp[k].qtd, desconto: calc.lp[k].desc, tecnico_id: Number(p.tecnico_id) })),
    });
    setProcessando(false);
    if (error) {
      setErro(mensagemErro(error));
      return null;
    }
    const nova = data as OrdemServico;
    setAlterado(false);
    if (!os) {
      router.replace(`/os/${nova.id}?aberta=1`);
      return nova;
    }
    setOs(nova);
    setOk(`O.S. nº ${nova.numero} gravada.`);
    router.refresh();
    return nova;
  }

  async function garantirSalvo() {
    if (os && (!alterado || encerrada)) return os;
    return salvar();
  }

  /** abre a janela já (evita bloqueio de pop-up) e define o endereço depois de gravar */
  async function abrirDepoisDeGravar(caminho: (o: OrdemServico) => string) {
    const janela = window.open("about:blank", "_blank");
    const o = await garantirSalvo();
    if (!o) return janela?.close();
    if (janela) janela.location.href = caminho(o);
    else window.open(caminho(o), "_blank");
  }

  async function enviarWhatsApp() {
    const janela = window.open("about:blank", "_blank");
    const o = await garantirSalvo();
    if (!o) return janela?.close();
    const { data: loja } = await supabaseBrowser().from("configuracoes").select("nome_fantasia").eq("id", 1).single();
    const texto = mensagemOS({
      numero: o.numero,
      cliente: cliente?.nome ?? "",
      veiculo: [veiculo.modelo, veiculo.ano].filter(Boolean).join(" ") + (veiculo.placa ? ` (${formatarPlaca(veiculo.placa)})` : ""),
      status: o.status,
      servicos: servicos.map((s, k) => ({ descricao: s.descricao, total: calc.ls[k].total })),
      pecas: pecas.map((p, k) => ({ descricao: p.descricao, quantidade: calc.lp[k].qtd, total: calc.lp[k].total })),
      total: Number(o.total),
      adiantamento: Number(o.adiantamento),
      link: `${window.location.origin}/o/os/${o.token_publico}`,
      loja: loja?.nome_fantasia ?? "Motomania",
    });
    const url = linkWhatsApp(cliente?.celular || cliente?.telefone, texto);
    if (janela) janela.location.href = url;
    else window.open(url, "_blank");
  }

  // ------------------------------------------------------ Ações do servidor
  async function executar(fn: () => PromiseLike<{ error: unknown }>, sucesso: string) {
    setProcessando(true);
    setErro("");
    const { error } = await fn();
    setProcessando(false);
    if (error) return setErro(mensagemErro(error)), false;
    setModal(null);
    setOk(sucesso);
    router.refresh();
    return true;
  }

  async function mudarStatus(s: StatusOS) {
    if (os?.status === "aguardando_autorizacao" && s !== "aguardando_autorizacao" &&
        !confirm("Confirmar a autorização do cliente? As peças reservadas serão baixadas do estoque.")) return;
    const o = await garantirSalvo();
    if (!o) return;
    await executar(() => supabaseBrowser().rpc("mudar_status_os", { p_id: o.id, p_status: s, p_observacao: null }), `Situação: ${STATUS_OS[s].rotulo}.`);
  }

  async function abrirModalCaixa(m: "adiantamento" | "entrega") {
    const o = await garantirSalvo();
    if (o) setModal(m);
  }

  // --------------------------------------------------------------- Teclado
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (modal) return;
      if (e.key === "F10") { e.preventDefault(); salvar(); }
      else if (e.key === "F9") { e.preventDefault(); setAba("pecas"); entrada.current?.abrirPesquisa(); }
      else if (e.key === "F8") { e.preventDefault(); setAba("pecas"); setTimeout(() => entrada.current?.focar(), 30); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  });

  const titulo = os ? `O.S. nº ${os.numero}` : "Nova Ordem de Serviço";
  const ABAS: { id: Aba; rotulo: string; icone: React.ReactNode; qtd?: number }[] = [
    { id: "veiculo", rotulo: "Veículo", icone: <Bike size={16} /> },
    { id: "mao", rotulo: "Mão de obra", icone: <Wrench size={16} />, qtd: servicos.length },
    { id: "pecas", rotulo: "Peças", icone: <PackageCheck size={16} />, qtd: pecas.length },
    { id: "laudo", rotulo: "Obs / Laudo", icone: <FileText size={16} /> },
    ...(dados ? [{ id: "historico" as Aba, rotulo: "Histórico", icone: <History size={16} /> }] : []),
  ];

  const selTecnico = (valor: string, aoMudar: (v: string) => void, rotulo = "Técnico") => (
    <Selecao value={valor} onChange={(e) => aoMudar(e.target.value)} disabled={encerrada} aria-label={rotulo}
      className={cn("h-8 min-w-32", !valor && "border-amber-400 bg-amber-50")}>
      <option value="">— técnico —</option>
      {tecnicosAtivos.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
    </Selecao>
  );

  return (
    <div className="mx-auto flex max-w-[1500px] flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-xl font-bold">{titulo}</h1>
          {os && <Selo cor={STATUS_OS[os.status].cor}>{STATUS_OS[os.status].rotulo}</Selo>}
          <Selo cor={PRIORIDADES[prioridade].cor}>Prioridade {PRIORIDADES[prioridade].rotulo.toLowerCase()}</Selo>
          {alterado && !encerrada && <span className="text-xs text-amber-700">alterações não gravadas</span>}
        </div>
        <div className="flex gap-3 text-xs text-zinc-500">
          <span><Tecla>F8</Tecla> peça</span>
          <span><Tecla>F9</Tecla> pesquisa</span>
          <span><Tecla>F10</Tecla> gravar</span>
        </div>
      </div>

      {encerrada && os?.status === "cancelada" && <Aviso>O.S. cancelada{os.motivo_cancelamento ? `: ${os.motivo_cancelamento}` : ""}.</Aviso>}
      {encerrada && os?.status === "entregue" && <Aviso tipo="info">O.S. entregue em {dataHora(os.saida_em)}. Garantia até {os.garantia_ate?.split("-").reverse().join("/")}.</Aviso>}
      {tecnicos?.length === 0 && (
        <Aviso tipo="info">Nenhum técnico cadastrado. {pode("admin", "gerente") ? <Link className="underline" href="/os/tecnicos">Cadastre os técnicos</Link> : "Peça a um gerente para cadastrar os técnicos"} para lançar serviços e peças.</Aviso>
      )}

      <div className="grid gap-4 xl:grid-cols-[1fr_340px]">
        <div className="flex min-w-0 flex-col gap-4">
          {/* Cabeçalho */}
          <Cartao>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
              {!os && (
                <Campo rotulo="Situação inicial" className="lg:col-span-2">
                  <Selecao value={statusInicial} onChange={(e) => setStatusInicial(e.target.value as StatusOS)}>
                    <option value="aguardando_autorizacao">Aguardando autorização do orçamento</option>
                    <option value="em_andamento">Em andamento (cliente já autorizou)</option>
                  </Selecao>
                </Campo>
              )}
              <Campo rotulo="Prioridade">
                <Selecao value={prioridade} onChange={(e) => { setPrioridade(e.target.value as Prioridade); mudar(); }} disabled={encerrada}>
                  {Object.entries(PRIORIDADES).map(([k, v]) => <option key={k} value={k}>{v.rotulo}</option>)}
                </Selecao>
              </Campo>
              <Campo rotulo="Entrada">
                <Entrada type="datetime-local" value={entradaEm} onChange={(e) => { setEntradaEm(e.target.value); mudar(); }} disabled={encerrada} />
              </Campo>
              <Campo rotulo="Previsão de pronto">
                <Entrada type="datetime-local" value={prontoPrevisao} onChange={(e) => { setProntoPrevisao(e.target.value); mudar(); }} disabled={encerrada} />
              </Campo>
              {os && (
                <>
                  <Campo rotulo="Pronto em"><Entrada value={os.pronto_em ? dataHora(os.pronto_em) : "—"} disabled /></Campo>
                  <Campo rotulo="Saída"><Entrada value={os.saida_em ? dataHora(os.saida_em) : "—"} disabled /></Campo>
                </>
              )}
              <Campo rotulo="Garantia até" dica={os?.status === "entregue" ? undefined : "Calculada na entrega se vazia"}>
                <Entrada type="date" value={garantiaAte} onChange={(e) => { setGarantiaAte(e.target.value); mudar(); }} disabled={encerrada} />
              </Campo>
            </div>
          </Cartao>

          {/* Cliente */}
          <Cartao titulo="Cliente">
            {encerrada ? (
              <div className="text-sm font-semibold">{cliente?.nome}</div>
            ) : (
              <SeletorCliente cliente={cliente} aoMudar={(c) => { setCliente(c); setVeiculoId(null); mudar(); }} obrigatorio />
            )}
          </Cartao>

          {/* Abas */}
          <div className="rounded-lg border border-zinc-200 bg-white shadow-sm">
            <div role="tablist" className="flex overflow-x-auto border-b border-zinc-200">
              {ABAS.map((a) => (
                <button key={a.id} role="tab" aria-selected={aba === a.id} onClick={() => setAba(a.id)}
                  className={cn("flex items-center gap-2 whitespace-nowrap border-b-2 px-4 py-3 text-sm font-medium",
                    aba === a.id ? "border-chama-600 text-chama-700" : "border-transparent text-zinc-600 hover:text-zinc-900")}>
                  {a.icone} {a.rotulo}
                  {!!a.qtd && <span className="rounded-full bg-zinc-100 px-1.5 text-xs">{a.qtd}</span>}
                </button>
              ))}
            </div>

            <div className="p-4">
              {/* Veículo */}
              <div hidden={aba !== "veiculo"} className="flex flex-col gap-3">
                {veiculos.length > 0 && !encerrada && (
                  <Campo rotulo="Moto do cliente" className="max-w-md">
                    <Selecao value={veiculoId ?? ""} onChange={(e) => escolherVeiculo(e.target.value)}>
                      <option value="">Nova moto…</option>
                      {veiculos.map((v) => <option key={v.id} value={v.id}>{[v.modelo, v.ano].filter(Boolean).join(" ")}{v.placa ? ` · ${formatarPlaca(v.placa)}` : ""}</option>)}
                    </Selecao>
                  </Campo>
                )}
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <Campo rotulo="Modelo" className="lg:col-span-2"><Entrada value={veiculo.modelo} onChange={(e) => setVei("modelo", e.target.value)} placeholder="Ex.: Titan 125" disabled={encerrada} /></Campo>
                  <Campo rotulo="Ano"><Entrada value={veiculo.ano} onChange={(e) => setVei("ano", e.target.value)} placeholder="2004" disabled={encerrada} /></Campo>
                  <Campo rotulo="Marca"><Entrada value={veiculo.marca} onChange={(e) => setVei("marca", e.target.value)} placeholder="Honda" disabled={encerrada} /></Campo>
                  <Campo rotulo="Placa"><Entrada value={veiculo.placa} onChange={(e) => setVei("placa", e.target.value.toUpperCase())} placeholder="ABC-1D23" className="uppercase" disabled={encerrada} /></Campo>
                  <Campo rotulo="Quilometragem"><Entrada value={veiculo.km} inputMode="numeric" onChange={(e) => setVei("km", e.target.value)} disabled={encerrada} /></Campo>
                  <Campo rotulo="Cor"><Entrada value={veiculo.cor} onChange={(e) => setVei("cor", e.target.value)} disabled={encerrada} /></Campo>
                  <Campo rotulo="Nº do chassi"><Entrada value={veiculo.chassi} onChange={(e) => setVei("chassi", e.target.value.toUpperCase())} className="uppercase" disabled={encerrada} /></Campo>
                  <Campo rotulo="Técnico responsável" className="lg:col-span-2">
                    <Selecao value={tecnicoId} onChange={(e) => { setTecnicoId(e.target.value); mudar(); }} disabled={encerrada}>
                      <option value="">—</option>
                      {tecnicosAtivos.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
                    </Selecao>
                  </Campo>
                  <Campo rotulo="Acessórios deixados com a moto" className="lg:col-span-2">
                    <Entrada value={acessorios} onChange={(e) => { setAcessorios(e.target.value); mudar(); }} placeholder="Ex.: capacete, baú, documento" disabled={encerrada} />
                  </Campo>
                </div>
                <Campo rotulo="Defeito / reclamação do cliente">
                  <AreaTexto rows={3} value={defeito} onChange={(e) => { setDefeito(e.target.value); mudar(); }} disabled={encerrada} />
                </Campo>
                <Campo rotulo="Observações gerais">
                  <AreaTexto rows={2} value={observacoes} onChange={(e) => { setObservacoes(e.target.value); mudar(); }} disabled={encerrada} />
                </Campo>
              </div>

              {/* Mão de obra */}
              <div hidden={aba !== "mao"} className="flex flex-col gap-3">
                {!encerrada && (
                  <div className="flex flex-wrap gap-2">
                    <Selecao className="max-w-sm" value="" onChange={(e) => { const p = padroes.find((x) => String(x.id) === e.target.value); if (p) adicionarServico(p); }} aria-label="Adicionar serviço padrão">
                      <option value="">+ Adicionar serviço padrão…</option>
                      {padroes.map((p) => <option key={p.id} value={p.id}>{p.descricao} — {dinheiro(p.valor)}{p.cobranca === "hora" ? "/h" : ""}</option>)}
                    </Selecao>
                    <Botao variante="secundario" onClick={() => adicionarServico()}><Plus size={16} /> Serviço avulso</Botao>
                    {pode("admin", "gerente") && <Link href="/os/servicos" className="self-center text-xs text-zinc-500 hover:underline">Cadastro de serviços padrão</Link>}
                  </div>
                )}
                <div className="overflow-x-auto">
                  <table className="tabela">
                    <thead>
                      <tr>
                        <th>Serviço</th><th>Cobrança</th><th>Data</th><th className="num">Qtd / horas</th><th>Término</th>
                        <th className="num">Valor</th><th className="num">Desconto</th><th>Técnico</th><th className="num">Total</th><th />
                      </tr>
                    </thead>
                    <tbody>
                      {servicos.map((s, k) => (
                        <tr key={k}>
                          <td className="min-w-56"><Entrada className="h-8" value={s.descricao} onChange={(e) => setServ(k, "descricao", e.target.value)} disabled={encerrada} aria-label="Descrição do serviço" /></td>
                          <td>
                            <Selecao className="h-8 w-32" value={s.cobranca} onChange={(e) => setServ(k, "cobranca", e.target.value)} disabled={encerrada} aria-label="Forma de cobrança">
                              {Object.entries(COBRANCAS).map(([c, r]) => <option key={c} value={c}>{r}</option>)}
                            </Selecao>
                          </td>
                          <td><Entrada type="date" className="h-8 w-36" value={s.data} onChange={(e) => setServ(k, "data", e.target.value)} disabled={encerrada} aria-label="Data" /></td>
                          <td><Entrada className="h-8 w-20 text-right" value={s.quantidade} onChange={(e) => setServ(k, "quantidade", e.target.value)} onFocus={(e) => e.target.select()} disabled={encerrada} aria-label={s.cobranca === "hora" ? "Horas" : "Quantidade"} /></td>
                          <td><Entrada type="time" className="h-8 w-28" value={s.hora_termino} onChange={(e) => setServ(k, "hora_termino", e.target.value)} disabled={encerrada} aria-label="Hora de término" /></td>
                          <td><Entrada className="h-8 w-24 text-right" value={s.valor} placeholder={s.cobranca === "hora" ? "R$/hora" : "R$"} onChange={(e) => setServ(k, "valor", e.target.value)} onFocus={(e) => e.target.select()} disabled={encerrada} aria-label="Valor" /></td>
                          <td><Entrada className="h-8 w-20 text-right" value={s.desconto} placeholder="0 ou %" onChange={(e) => setServ(k, "desconto", e.target.value)} disabled={encerrada} aria-label="Desconto do serviço" /></td>
                          <td>{selTecnico(s.tecnico_id, (v) => setServ(k, "tecnico_id", v))}</td>
                          <td className="num font-semibold">{dinheiro(calc.ls[k]?.total)}</td>
                          <td>{!encerrada && <button onClick={() => { setServicos((l) => l.filter((_, j) => j !== k)); mudar(); }} className="text-zinc-400 hover:text-red-600" title="Remover serviço"><Trash2 size={16} /></button>}</td>
                        </tr>
                      ))}
                      {!servicos.length && <tr><td colSpan={10} className="py-6 text-center text-zinc-500">Nenhum serviço lançado.</td></tr>}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Peças */}
              <div hidden={aba !== "pecas"} className="flex flex-col gap-3">
                {!encerrada && <EntradaItem ref={entrada} aoAdicionar={adicionarPeca} aoErro={setErro} />}
                {os && !os.estoque_baixado && pecas.length > 0 && (
                  <p className="text-xs text-amber-700">Peças <b>reservadas</b>: saem do estoque quando o cliente autorizar o serviço.</p>
                )}
                <div className="overflow-x-auto">
                  <table className="tabela">
                    <thead>
                      <tr>
                        <th>Nº peça</th><th>Descrição</th><th>Local</th><th className="num">Disp.</th><th className="num">Unitário</th>
                        <th className="num">Qtd</th><th className="num">Desconto</th><th>Técnico</th><th className="num">Total</th><th />
                      </tr>
                    </thead>
                    <tbody>
                      {pecas.map((p, k) => {
                        const falta = p.nova && p.disponivel != null && (calc.lp[k]?.qtd ?? 0) > p.disponivel;
                        return (
                          <tr key={p.produto_id}>
                            <td className="whitespace-nowrap text-xs">{p.numero_fabricante || p.codigo_barras}</td>
                            <td className="min-w-48">{p.descricao}</td>
                            <td className="text-xs font-semibold text-sangue-700">{p.localizacao}</td>
                            <td className={cn("num", falta ? "font-semibold text-red-600" : "text-zinc-600")} title={falta ? "Quantidade maior que o disponível" : undefined}>
                              {p.disponivel != null ? quantidade(p.disponivel) : "—"}
                            </td>
                            <td className="num">{dinheiro(p.preco)}</td>
                            <td><Entrada className="h-8 w-20 text-right" value={p.quantidade} onChange={(e) => setPeca(k, "quantidade", e.target.value)} onFocus={(e) => e.target.select()} disabled={encerrada} aria-label="Quantidade da peça" /></td>
                            <td><Entrada className="h-8 w-20 text-right" value={p.desconto} placeholder="0 ou %" onChange={(e) => setPeca(k, "desconto", e.target.value)} disabled={encerrada} aria-label="Desconto da peça" /></td>
                            <td>{selTecnico(p.tecnico_id, (v) => setPeca(k, "tecnico_id", v))}</td>
                            <td className="num font-semibold">{dinheiro(calc.lp[k]?.total)}</td>
                            <td>{!encerrada && <button onClick={() => { setPecas((l) => l.filter((_, j) => j !== k)); mudar(); }} className="text-zinc-400 hover:text-red-600" title="Remover peça"><Trash2 size={16} /></button>}</td>
                          </tr>
                        );
                      })}
                      {!pecas.length && <tr><td colSpan={10} className="py-6 text-center text-zinc-500">Bipe ou pesquise as peças aplicadas na moto.</td></tr>}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Laudo */}
              <div hidden={aba !== "laudo"} className="flex flex-col gap-3">
                <Campo rotulo="Laudo técnico (diagnóstico e serviço executado)">
                  <AreaTexto rows={12} value={laudo} onChange={(e) => { setLaudo(e.target.value); mudar(); }} disabled={encerrada}
                    placeholder="Descreva o que foi diagnosticado, o que foi feito e recomendações ao cliente." />
                </Campo>
              </div>

              {/* Histórico */}
              {dados && (
                <div hidden={aba !== "historico"} className="grid gap-4 lg:grid-cols-2">
                  <div>
                    <h3 className="mb-2 text-sm font-semibold">Situações</h3>
                    <ul className="flex flex-col gap-2 text-sm">
                      {dados.historico.map((h) => (
                        <li key={h.id} className="rounded border border-zinc-100 p-2">
                          <div className="flex justify-between text-xs text-zinc-500"><span>{dataHora(h.created_at)}</span><span>{h.usuario}</span></div>
                          {h.status_novo && <div className="font-medium">{h.status_anterior ? `${STATUS_OS[h.status_anterior].rotulo} → ` : ""}{STATUS_OS[h.status_novo].rotulo}</div>}
                          {h.observacao && <div className="text-zinc-600">{h.observacao}</div>}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <h3 className="mb-2 text-sm font-semibold">Pagamentos</h3>
                    <ul className="flex flex-col gap-1 text-sm">
                      {dados.pagamentos.map((p) => (
                        <li key={p.id} className="flex justify-between rounded border border-zinc-100 p-2">
                          <span>{dataHora(p.created_at)} · {FORMAS[p.forma as FormaPagamento]}{p.parcelas > 1 ? ` ${p.parcelas}x` : ""}{p.adiantamento ? " (adiantamento)" : ""}</span>
                          <b>{dinheiro(p.valor)}</b>
                        </li>
                      ))}
                      {!dados.pagamentos.length && <li className="text-zinc-500">Nenhum pagamento.</li>}
                    </ul>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Resumo financeiro (sempre visível) */}
        <div className="flex flex-col gap-3 xl:sticky xl:top-4 xl:self-start">
          <Cartao titulo="Resumo financeiro">
            <dl className="flex flex-col gap-1.5 text-sm">
              <LinhaResumo rotulo="Mão de obra" valor={calc.mo} />
              <LinhaResumo rotulo="Peças" valor={calc.pc} />
              <LinhaEditavel rotulo="Deslocamento" valor={deslocamento} aoMudar={(v) => { setDeslocamento(v); mudar(); }} desab={encerrada} />
              <LinhaEditavel rotulo="Serviço de guincho" valor={guincho} aoMudar={(v) => { setGuincho(v); mudar(); }} desab={encerrada} />
              <LinhaEditavel rotulo="Outros" valor={outros} aoMudar={(v) => { setOutros(v); mudar(); }} desab={encerrada} />
              {calc.descItens > 0 && <LinhaResumo rotulo="Descontos nos itens" valor={-calc.descItens} />}
              <LinhaEditavel rotulo="Desconto geral" valor={desconto} aoMudar={(v) => { setDesconto(v); mudar(); }} desab={encerrada} placeholder="0 ou %" />
              <div className="mt-1 flex items-center justify-between rounded-md bg-carvao-900 px-3 py-2 text-white">
                <span className="font-semibold">Valor total</span>
                <span className="text-xl font-extrabold tabular-nums text-ouro-400">{dinheiro(calc.total)}</span>
              </div>
              <LinhaResumo rotulo="Adiantamento" valor={-calc.adiantamento} />
              <div className="flex justify-between border-t pt-1.5 font-semibold">
                <span>{os?.status === "entregue" ? "Recebido na entrega" : "Restante a receber"}</span>
                <span className="tabular-nums">{dinheiro(Math.max(calc.restante, 0))}</span>
              </div>
            </dl>
          </Cartao>

          <Aviso>{erro}</Aviso>
          <Aviso tipo="ok">{ok}</Aviso>
          {recemAberta && os && (
            <Botao variante="secundario" onClick={() => window.open(`/imprimir/os/${os.id}/entrada`, "_blank")}><Printer size={16} /> Imprimir recibo de entrada</Botao>
          )}

          {!encerrada && (
            <Botao tamanho="lg" onClick={salvar} disabled={processando}><Save size={18} /> {processando ? "Gravando..." : "Gravar O.S. (F10)"}</Botao>
          )}

          {os && !encerrada && (
            <div className="grid grid-cols-2 gap-2">
              {PROXIMOS[os.status].map((s) => (
                <Botao key={s} variante={s === "em_andamento" && os.status === "aguardando_autorizacao" ? "primario" : "secundario"}
                  className={cn(os.status === "aguardando_autorizacao" && "col-span-2")} onClick={() => mudarStatus(s)} disabled={processando}>
                  {os.status === "aguardando_autorizacao" ? <><CheckCircle2 size={16} /> Cliente autorizou</> : STATUS_OS[s].rotulo}
                </Botao>
              ))}
            </div>
          )}

          {os && !encerrada && podeCaixa && (
            <div className="grid grid-cols-2 gap-2">
              <Botao variante="secundario" onClick={() => abrirModalCaixa("adiantamento")} disabled={processando}><HandCoins size={16} /> Adiantamento</Botao>
              <Botao className="bg-emerald-700 hover:bg-emerald-800" onClick={() => abrirModalCaixa("entrega")} disabled={processando}><Bike size={16} /> Entregar</Botao>
            </div>
          )}

          {os && (
            <div className="grid grid-cols-2 gap-2">
              <Botao variante="secundario" onClick={() => abrirDepoisDeGravar((o) => `/imprimir/os/${o.id}`)}><Printer size={16} /> Imprimir O.S.</Botao>
              <Botao variante="secundario" onClick={() => abrirDepoisDeGravar((o) => `/imprimir/os/${o.id}/entrada`)}><ClipboardList size={16} /> Recibo entrada</Botao>
              <Botao className="col-span-2 bg-[#25D366] hover:bg-[#1ebe5b]" onClick={enviarWhatsApp} disabled={!cliente}><MessageCircle size={16} /> Enviar pelo WhatsApp</Botao>
            </div>
          )}

          {os && os.status !== "cancelada" && (pode("admin", "gerente") || (podeCaixa && !os.estoque_baixado)) && (
            <Botao variante="fantasma" className="text-red-700" onClick={() => setModal("cancelar")}><Ban size={16} /> Cancelar O.S.</Botao>
          )}
          {os && <Link href={`/o/os/${os.token_publico}`} target="_blank" className="text-center text-xs text-zinc-500 hover:underline">Link do cliente</Link>}

          {os && os.status !== "cancelada" && podeCaixa && (
            <NotasFiscais origemTipo="os" origemId={os.id} liberado={os.status === "entregue"}
              temProdutos={Number(os.total_pecas) > 0} temServicos={Number(os.total_mao_obra) + Number(os.deslocamento) + Number(os.guincho) + Number(os.outros) > 0}
              motivoBloqueio="As notas (peças e serviços separadas) são emitidas depois da entrega da moto." />
          )}
        </div>
      </div>

      {os && (
        <>
          <ModalAdiantamento aberto={modal === "adiantamento"} aoFechar={() => setModal(null)} processando={processando} erro={erro}
            aoConfirmar={(forma, valor, parcelas) => executar(() => supabaseBrowser().rpc("registrar_adiantamento_os", { p_id: os.id, p_forma: forma, p_valor: valor, p_parcelas: parcelas }), "Adiantamento registrado.")} />
          <ModalPagamento aberto={modal === "entrega"} total={Math.max(calc.restante, 0)} aoFechar={() => setModal(null)} processando={processando} erro={erro}
            permiteNota={false} titulo="Entrega da moto" rotuloConfirmar="Entregar"
            aoConfirmar={(pags: Pagamento[]) => executar(() => supabaseBrowser().rpc("entregar_os", { p_id: os.id, p_pagamentos: pags }), "Moto entregue. O.S. encerrada.")} />
          <ModalCancelar aberto={modal === "cancelar"} aoFechar={() => setModal(null)} processando={processando} erro={erro} baixado={os.estoque_baixado}
            aoConfirmar={(motivo) => executar(() => supabaseBrowser().rpc("cancelar_os", { p_id: os.id, p_motivo: motivo }), "O.S. cancelada.")} />
        </>
      )}
    </div>
  );
}

function LinhaResumo({ rotulo, valor }: { rotulo: string; valor: number }) {
  return (
    <div className="flex justify-between">
      <dt className="text-zinc-600">{rotulo}</dt>
      <dd className={cn("tabular-nums", valor < 0 && "text-emerald-700")}>{valor < 0 ? `− ${dinheiro(-valor)}` : dinheiro(valor || 0)}</dd>
    </div>
  );
}

function LinhaEditavel({ rotulo, valor, aoMudar, desab, placeholder = "0,00" }: { rotulo: string; valor: string; aoMudar: (v: string) => void; desab: boolean; placeholder?: string }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <dt className="text-zinc-600">{rotulo}</dt>
      <dd><Entrada className="h-8 w-28 text-right" value={valor} placeholder={placeholder} onChange={(e) => aoMudar(e.target.value)} disabled={desab} aria-label={rotulo} /></dd>
    </div>
  );
}

function ModalAdiantamento({ aberto, aoFechar, aoConfirmar, processando, erro }: {
  aberto: boolean; aoFechar: () => void; aoConfirmar: (forma: FormaPagamento, valor: number, parcelas: number) => void; processando: boolean; erro: string;
}) {
  const [forma, setForma] = useState<FormaPagamento>("pix");
  const [valor, setValor] = useState("");
  const [parcelas, setParcelas] = useState(1);
  useEffect(() => { if (aberto) { setValor(""); setParcelas(1); } }, [aberto]);
  return (
    <Modal aberto={aberto} aoFechar={aoFechar} titulo="Adiantamento (sinal)">
      <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); aoConfirmar(forma, parseNumero(valor), parcelas); }}>
        <div className="grid grid-cols-2 gap-3">
          <Campo rotulo="Forma">
            <Selecao value={forma} onChange={(e) => setForma(e.target.value as FormaPagamento)}>
              {Object.entries(FORMAS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Selecao>
          </Campo>
          <Campo rotulo="Valor"><Entrada autoFocus inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} className="text-right" required /></Campo>
          {forma === "credito" && (
            <Campo rotulo="Parcelas">
              <Selecao value={parcelas} onChange={(e) => setParcelas(Number(e.target.value))}>
                {Array.from({ length: 12 }, (_, k) => k + 1).map((n) => <option key={n} value={n}>{n}x</option>)}
              </Selecao>
            </Campo>
          )}
        </div>
        <Aviso>{erro}</Aviso>
        <Botao type="submit" disabled={processando || !(parseNumero(valor) > 0)}>{processando ? "Registrando..." : "Registrar adiantamento"}</Botao>
      </form>
    </Modal>
  );
}

function ModalCancelar({ aberto, aoFechar, aoConfirmar, processando, erro, baixado }: {
  aberto: boolean; aoFechar: () => void; aoConfirmar: (motivo: string) => void; processando: boolean; erro: string; baixado: boolean;
}) {
  const [motivo, setMotivo] = useState("");
  useEffect(() => { if (aberto) setMotivo(""); }, [aberto]);
  return (
    <Modal aberto={aberto} aoFechar={aoFechar} titulo="Cancelar O.S.">
      <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); aoConfirmar(motivo); }}>
        <p className="text-sm text-zinc-600">
          {baixado ? "As peças já baixadas voltam para o estoque." : "As peças reservadas são liberadas no estoque."} Adiantamentos ficam registrados para devolução.
        </p>
        <Campo rotulo="Motivo"><AreaTexto autoFocus rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} required /></Campo>
        <Aviso>{erro}</Aviso>
        <Botao variante="perigo" type="submit" disabled={processando || !motivo.trim()}>{processando ? "Cancelando..." : "Confirmar cancelamento"}</Botao>
      </form>
    </Modal>
  );
}
