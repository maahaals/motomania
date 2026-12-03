"use client";
import { useEffect, useMemo, useState } from "react";
import { Pencil, Plus, Search } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { dinheiro, mensagemErro, parseNumero } from "@/lib/utils";
import { COBRANCAS, type Cobranca, type ServicoPadrao } from "@/lib/os";
import { Aviso, Botao, Campo, Cartao, Entrada, Modal, Selecao, Selo } from "@/components/ui";
import { usePerfil } from "@/components/shell/PerfilContext";

type Form = { id?: number; descricao: string; cobranca: Cobranca; valor: string; tempo: string; lc116: string; ativo: boolean };
const VAZIO: Form = { descricao: "", cobranca: "servico", valor: "", tempo: "", lc116: "", ativo: true };
const br = (n: number | null) => (n == null ? "" : Number(n).toFixed(2).replace(".", ","));

export default function Servicos() {
  const { pode } = usePerfil();
  const gestor = pode("admin", "gerente");
  const [lista, setLista] = useState<ServicoPadrao[]>([]);
  const [filtro, setFiltro] = useState("");
  const [form, setForm] = useState<Form | null>(null);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  const carregar = () => supabaseBrowser().from("servicos").select("*").order("descricao").then(({ data }) => setLista((data ?? []) as ServicoPadrao[]));
  useEffect(() => { carregar(); }, []);

  const visiveis = useMemo(() => {
    const t = filtro.trim().toLowerCase();
    return t ? lista.filter((s) => s.descricao.toLowerCase().includes(t)) : lista;
  }, [lista, filtro]);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setErro("");
    const reg = {
      descricao: form.descricao.trim(), cobranca: form.cobranca, valor: parseNumero(form.valor),
      tempo_estimado: form.tempo.trim() ? parseNumero(form.tempo) : null, codigo_lc116: form.lc116.trim() || null, ativo: form.ativo,
    };
    if (reg.valor < 0) return setErro("Valor inválido.");
    setSalvando(true);
    const sb = supabaseBrowser();
    const { error } = form.id ? await sb.from("servicos").update(reg).eq("id", form.id) : await sb.from("servicos").insert(reg);
    setSalvando(false);
    if (error) return setErro(mensagemErro(error));
    setForm(null);
    carregar();
  }

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Serviços padrão</h1>
        {gestor && <Botao onClick={() => { setErro(""); setForm(VAZIO); }}><Plus size={16} /> Novo serviço</Botao>}
      </div>
      {!gestor && <Aviso tipo="info">Somente administradores e gerentes alteram a tabela de serviços.</Aviso>}
      <Cartao>
        <div className="relative mb-3">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" size={16} />
          <Entrada value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder="Filtrar serviços..." className="pl-9" />
        </div>
        <table className="tabela">
          <thead><tr><th>Descrição</th><th>Cobrança</th><th className="num">Valor</th><th className="num">Tempo est.</th><th>LC 116</th><th /><th /></tr></thead>
          <tbody>
            {visiveis.map((s) => (
              <tr key={s.id} className={s.ativo ? "" : "text-zinc-400"}>
                <td className="font-medium">{s.descricao}</td>
                <td>{COBRANCAS[s.cobranca]}</td>
                <td className="num">{dinheiro(s.valor)}{s.cobranca === "hora" ? "/h" : ""}</td>
                <td className="num">{s.tempo_estimado ? `${br(s.tempo_estimado)} h` : ""}</td>
                <td>{s.codigo_lc116}</td>
                <td>{!s.ativo && <Selo>inativo</Selo>}</td>
                <td>
                  {gestor && (
                    <button title="Editar" className="text-zinc-400 hover:text-zinc-800" onClick={() => {
                      setErro("");
                      setForm({ id: s.id, descricao: s.descricao, cobranca: s.cobranca, valor: br(s.valor), tempo: br(s.tempo_estimado), lc116: s.codigo_lc116 ?? "", ativo: s.ativo });
                    }}><Pencil size={14} /></button>
                  )}
                </td>
              </tr>
            ))}
            {!visiveis.length && <tr><td colSpan={7} className="py-6 text-center text-zinc-500">Nenhum serviço cadastrado.</td></tr>}
          </tbody>
        </table>
      </Cartao>

      <Modal aberto={!!form} aoFechar={() => setForm(null)} titulo={form?.id ? "Editar serviço" : "Novo serviço"}>
        {form && (
          <form onSubmit={salvar} className="flex flex-col gap-3">
            <Campo rotulo="Descrição"><Entrada autoFocus required value={form.descricao} onChange={(e) => setForm({ ...form, descricao: e.target.value })} placeholder="Ex.: Troca de óleo" /></Campo>
            <div className="grid grid-cols-2 gap-3">
              <Campo rotulo="Cobrança">
                <Selecao value={form.cobranca} onChange={(e) => setForm({ ...form, cobranca: e.target.value as Cobranca })}>
                  {Object.entries(COBRANCAS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </Selecao>
              </Campo>
              <Campo rotulo={form.cobranca === "hora" ? "Valor da hora" : "Valor do serviço"}>
                <Entrada inputMode="decimal" className="text-right" required value={form.valor} onChange={(e) => setForm({ ...form, valor: e.target.value })} />
              </Campo>
              <Campo rotulo="Tempo estimado (horas)"><Entrada inputMode="decimal" className="text-right" value={form.tempo} onChange={(e) => setForm({ ...form, tempo: e.target.value })} /></Campo>
              <Campo rotulo="Item LC 116 (NFS-e)" dica="Ex.: 14.01"><Entrada value={form.lc116} onChange={(e) => setForm({ ...form, lc116: e.target.value })} /></Campo>
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.ativo} onChange={(e) => setForm({ ...form, ativo: e.target.checked })} /> Ativo</label>
            <Aviso>{erro}</Aviso>
            <Botao type="submit" disabled={salvando}>{salvando ? "Gravando..." : "Gravar"}</Botao>
          </form>
        )}
      </Modal>
    </div>
  );
}
