"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Search } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { dataHora, dinheiro, mensagemErro } from "@/lib/utils";
import { formatarPlaca, PRIORIDADES, STATUS_OS, type OrdemServico, type Prioridade, type StatusOS, type Tecnico } from "@/lib/os";
import { Aviso, Botao, Campo, Entrada, Selecao, Selo } from "@/components/ui";

type Linha = OrdemServico & { cliente_nome: string; cliente_telefone: string | null; tecnico_nome: string | null };

const ABERTAS: StatusOS[] = ["aguardando_autorizacao", "em_andamento", "aguardando_peca", "pronta"];
const hoje = () => new Date().toLocaleDateString("sv-SE");
const diasAtras = (n: number) => new Date(Date.now() - n * 86400000).toLocaleDateString("sv-SE");
const ORDEM_PRIORIDADE: Record<Prioridade, number> = { urgente: 0, alta: 1, normal: 2, baixa: 3 };

export function ListaOS() {
  const router = useRouter();
  const [status, setStatus] = useState("abertas");
  const [de, setDe] = useState(diasAtras(90));
  const [ate, setAte] = useState(hoje());
  const [cliente, setCliente] = useState("");
  const [placa, setPlaca] = useState("");
  const [prioridade, setPrioridade] = useState("");
  const [tecnico, setTecnico] = useState("");
  const [tecnicos, setTecnicos] = useState<Tecnico[]>([]);
  const [lista, setLista] = useState<Linha[]>([]);
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(false);

  useEffect(() => {
    supabaseBrowser().from("tecnicos").select("*").order("nome").then(({ data }) => setTecnicos((data ?? []) as Tecnico[]));
  }, []);

  useEffect(() => {
    setCarregando(true);
    let q = supabaseBrowser().from("vw_os").select("*").order("entrada_em", { ascending: false }).limit(1000);
    // O.S. em aberto aparecem todas, independentemente da data de entrada
    if (status === "abertas") q = q.in("status", ABERTAS);
    else {
      q = q.gte("entrada_em", new Date(`${de}T00:00:00`).toISOString()).lte("entrada_em", new Date(`${ate}T23:59:59.999`).toISOString());
      if (status) q = q.eq("status", status);
    }
    if (prioridade) q = q.eq("prioridade", prioridade);
    if (tecnico) q = q.eq("tecnico_id", Number(tecnico));
    q.then(({ data, error }) => {
      setCarregando(false);
      if (error) return setErro(mensagemErro(error));
      setErro("");
      setLista((data ?? []) as Linha[]);
    });
  }, [status, de, ate, prioridade, tecnico]);

  const filtrada = useMemo(() => {
    const c = cliente.trim().toLowerCase();
    const p = placa.toUpperCase().replace(/[^A-Z0-9]/g, "");
    let l = lista.filter((o) =>
      (!c || String(o.numero) === c || o.cliente_nome.toLowerCase().includes(c) || (o.veiculo_modelo ?? "").toLowerCase().includes(c)) &&
      (!p || (o.veiculo_placa ?? "").includes(p)),
    );
    if (status === "abertas") l = [...l].sort((a, b) => ORDEM_PRIORIDADE[a.prioridade] - ORDEM_PRIORIDADE[b.prioridade] || a.numero - b.numero);
    return l;
  }, [lista, cliente, placa, status]);

  const contagem = useMemo(() => {
    const m = new Map<StatusOS, number>();
    lista.forEach((o) => m.set(o.status, (m.get(o.status) ?? 0) + 1));
    return m;
  }, [lista]);

  const agora = new Date().toISOString();

  return (
    <div className="mx-auto flex max-w-[1500px] flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">Ordens de Serviço</h1>
        <Link href="/os/nova"><Botao><Plus size={16} /> Nova O.S. <span className="text-xs opacity-75">(F6)</span></Botao></Link>
      </div>

      <div className="grid gap-2 rounded-lg border border-zinc-200 bg-white p-3 sm:grid-cols-2 lg:grid-cols-[210px_140px_140px_1fr_150px_140px_180px]">
        <Campo rotulo="Situação">
          <Selecao value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="abertas">Somente em aberto</option>
            <option value="">Todas (no período)</option>
            {Object.entries(STATUS_OS).map(([k, v]) => <option key={k} value={k}>{v.rotulo}</option>)}
          </Selecao>
        </Campo>
        <Campo rotulo="Entrada de"><Entrada type="date" value={de} onChange={(e) => setDe(e.target.value)} disabled={status === "abertas"} /></Campo>
        <Campo rotulo="Até"><Entrada type="date" value={ate} onChange={(e) => setAte(e.target.value)} disabled={status === "abertas"} /></Campo>
        <Campo rotulo="Cliente / moto / nº">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" size={16} />
            <Entrada value={cliente} onChange={(e) => setCliente(e.target.value)} placeholder="Nome, modelo ou número" className="pl-9" />
          </div>
        </Campo>
        <Campo rotulo="Placa"><Entrada value={placa} onChange={(e) => setPlaca(e.target.value)} placeholder="ABC1D23" className="uppercase" /></Campo>
        <Campo rotulo="Prioridade">
          <Selecao value={prioridade} onChange={(e) => setPrioridade(e.target.value)}>
            <option value="">Todas</option>
            {Object.entries(PRIORIDADES).map(([k, v]) => <option key={k} value={k}>{v.rotulo}</option>)}
          </Selecao>
        </Campo>
        <Campo rotulo="Técnico">
          <Selecao value={tecnico} onChange={(e) => setTecnico(e.target.value)}>
            <option value="">Todos</option>
            {tecnicos.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
          </Selecao>
        </Campo>
      </div>

      {status === "abertas" && (
        <div className="flex flex-wrap gap-2 text-sm">
          {ABERTAS.map((s) => (
            <button key={s} onClick={() => setStatus(s)} className="rounded-lg border border-zinc-200 bg-white px-3 py-2 hover:border-zinc-400">
              <span className="text-zinc-600">{STATUS_OS[s].rotulo}</span> <b className="ml-1 tabular-nums">{contagem.get(s) ?? 0}</b>
            </button>
          ))}
        </div>
      )}

      <Aviso>{erro}</Aviso>
      <div className="overflow-auto rounded-lg border border-zinc-200 bg-white">
        <table className="tabela">
          <thead>
            <tr>
              <th>Nº</th><th>Entrada</th><th>Cliente</th><th>Moto</th><th>Placa</th><th>Técnico</th>
              <th>Prioridade</th><th>Situação</th><th>Previsão</th><th className="num">Total</th>
            </tr>
          </thead>
          <tbody>
            {filtrada.map((o) => {
              const atrasada = !!o.pronto_previsao && o.pronto_previsao < agora && ABERTAS.includes(o.status) && o.status !== "pronta";
              return (
                <tr key={o.id} className="cursor-pointer" onClick={() => router.push(`/os/${o.id}`)}>
                  <td className="font-semibold">{o.numero}</td>
                  <td className="whitespace-nowrap">{dataHora(o.entrada_em)}</td>
                  <td>{o.cliente_nome}</td>
                  <td>{[o.veiculo_modelo, o.veiculo_ano].filter(Boolean).join(" ")}</td>
                  <td className="whitespace-nowrap font-mono text-xs">{formatarPlaca(o.veiculo_placa)}</td>
                  <td>{o.tecnico_nome}</td>
                  <td><Selo cor={PRIORIDADES[o.prioridade].cor}>{PRIORIDADES[o.prioridade].rotulo}</Selo></td>
                  <td><Selo cor={STATUS_OS[o.status].cor}>{STATUS_OS[o.status].rotulo}</Selo></td>
                  <td className={atrasada ? "whitespace-nowrap font-semibold text-red-600" : "whitespace-nowrap"}>{o.pronto_previsao ? dataHora(o.pronto_previsao) : ""}</td>
                  <td className="num font-semibold">{dinheiro(o.total)}</td>
                </tr>
              );
            })}
            {!carregando && filtrada.length === 0 && (
              <tr><td colSpan={10} className="py-8 text-center text-zinc-500">Nenhuma O.S. encontrada.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
