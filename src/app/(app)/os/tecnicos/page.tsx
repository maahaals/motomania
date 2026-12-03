"use client";
import { useEffect, useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { mensagemErro, parseNumero } from "@/lib/utils";
import { formatarTelefone } from "@/lib/vendas";
import type { Tecnico } from "@/lib/os";
import { Aviso, Botao, Campo, Cartao, Entrada, Modal, Selecao, Selo } from "@/components/ui";
import { usePerfil } from "@/components/shell/PerfilContext";

type Form = { id?: number; nome: string; telefone: string; perfil_id: string; servico: string; peca: string; ativo: boolean };
const VAZIO: Form = { nome: "", telefone: "", perfil_id: "", servico: "0", peca: "0", ativo: true };
const pct = (n: number) => String(Number(n)).replace(".", ",");

export default function Tecnicos() {
  const { pode } = usePerfil();
  const gestor = pode("admin", "gerente");
  const [lista, setLista] = useState<Tecnico[]>([]);
  const [usuarios, setUsuarios] = useState<{ id: string; nome: string }[]>([]);
  const [form, setForm] = useState<Form | null>(null);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  const carregar = () => supabaseBrowser().from("tecnicos").select("*").order("nome").then(({ data }) => setLista((data ?? []) as Tecnico[]));
  useEffect(() => {
    carregar();
    supabaseBrowser().from("perfis").select("id, nome").eq("ativo", true).order("nome").then(({ data }) => setUsuarios(data ?? []));
  }, []);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setErro("");
    const servico = parseNumero(form.servico), peca = parseNumero(form.peca);
    if (servico < 0 || servico > 100 || peca < 0 || peca > 100) return setErro("A comissão deve ficar entre 0% e 100%.");
    const reg = {
      nome: form.nome.trim(), telefone: form.telefone.trim() || null, perfil_id: form.perfil_id || null,
      comissao_servico_pct: servico, comissao_peca_pct: peca, ativo: form.ativo,
    };
    setSalvando(true);
    const sb = supabaseBrowser();
    const { error } = form.id ? await sb.from("tecnicos").update(reg).eq("id", form.id) : await sb.from("tecnicos").insert(reg);
    setSalvando(false);
    if (error) return setErro(mensagemErro(error));
    setForm(null);
    carregar();
  }

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Técnicos</h1>
        {gestor && <Botao onClick={() => { setErro(""); setForm(VAZIO); }}><Plus size={16} /> Novo técnico</Botao>}
      </div>
      {!gestor && <Aviso tipo="info">Somente administradores e gerentes alteram o cadastro de técnicos.</Aviso>}
      <Cartao>
        <table className="tabela">
          <thead><tr><th>Nome</th><th>Telefone</th><th>Login</th><th className="num">Comissão serviços</th><th className="num">Comissão peças</th><th /><th /></tr></thead>
          <tbody>
            {lista.map((t) => (
              <tr key={t.id} className={t.ativo ? "" : "text-zinc-400"}>
                <td className="font-medium">{t.nome}</td>
                <td>{formatarTelefone(t.telefone)}</td>
                <td>{usuarios.find((u) => u.id === t.perfil_id)?.nome}</td>
                <td className="num">{pct(t.comissao_servico_pct)}%</td>
                <td className="num">{pct(t.comissao_peca_pct)}%</td>
                <td>{!t.ativo && <Selo>inativo</Selo>}</td>
                <td>
                  {gestor && (
                    <button title="Editar" className="text-zinc-400 hover:text-zinc-800" onClick={() => {
                      setErro("");
                      setForm({ id: t.id, nome: t.nome, telefone: t.telefone ?? "", perfil_id: t.perfil_id ?? "", servico: pct(t.comissao_servico_pct), peca: pct(t.comissao_peca_pct), ativo: t.ativo });
                    }}><Pencil size={14} /></button>
                  )}
                </td>
              </tr>
            ))}
            {!lista.length && <tr><td colSpan={7} className="py-6 text-center text-zinc-500">Nenhum técnico cadastrado.</td></tr>}
          </tbody>
        </table>
        <p className="mt-3 text-xs text-zinc-500">
          As comissões são calculadas sobre o valor líquido de cada serviço e de cada peça lançados para o técnico na O.S. (relatório de comissões).
        </p>
      </Cartao>

      <Modal aberto={!!form} aoFechar={() => setForm(null)} titulo={form?.id ? "Editar técnico" : "Novo técnico"}>
        {form && (
          <form onSubmit={salvar} className="flex flex-col gap-3">
            <Campo rotulo="Nome"><Entrada autoFocus required value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} /></Campo>
            <div className="grid grid-cols-2 gap-3">
              <Campo rotulo="Telefone"><Entrada value={form.telefone} onChange={(e) => setForm({ ...form, telefone: e.target.value })} /></Campo>
              <Campo rotulo="Login no sistema (opcional)">
                <Selecao value={form.perfil_id} onChange={(e) => setForm({ ...form, perfil_id: e.target.value })}>
                  <option value="">—</option>
                  {usuarios.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
                </Selecao>
              </Campo>
              <Campo rotulo="Comissão sobre serviços (%)"><Entrada inputMode="decimal" className="text-right" value={form.servico} onChange={(e) => setForm({ ...form, servico: e.target.value })} /></Campo>
              <Campo rotulo="Comissão sobre peças (%)"><Entrada inputMode="decimal" className="text-right" value={form.peca} onChange={(e) => setForm({ ...form, peca: e.target.value })} /></Campo>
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
