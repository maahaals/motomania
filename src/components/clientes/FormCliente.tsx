"use client";
import { useState } from "react";
import { Save, Search } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Cliente } from "@/lib/types";
import { cnpjValido, cpfValido, digitos, formatarDocumento, formatarTelefone } from "@/lib/vendas";
import { mensagemErro } from "@/lib/utils";
import { AreaTexto, Aviso, Botao, Campo, Entrada } from "@/components/ui";

const CAMPOS = [
  "nome", "nome_fantasia", "cpf_cnpj", "rg_ie", "email", "telefone", "celular", "cep", "endereco", "numero",
  "complemento", "bairro", "cidade", "uf", "codigo_municipio_ibge", "data_nascimento", "observacoes",
] as const;
type Form = Record<(typeof CAMPOS)[number], string>;

function deCliente(c?: Partial<Cliente>): Form {
  const f = {} as Form;
  CAMPOS.forEach((k) => (f[k] = String((c as Record<string, unknown> | undefined)?.[k] ?? "")));
  f.cpf_cnpj = formatarDocumento(f.cpf_cnpj);
  f.celular = formatarTelefone(f.celular);
  f.telefone = formatarTelefone(f.telefone);
  return f;
}

/** Cadastro de cliente com dados completos para nota fiscal. Usado na tela e no cadastro rápido. */
export function FormCliente({ cliente, inicial, aoSalvar, compacto }: { cliente?: Cliente; inicial?: Partial<Cliente>; aoSalvar: (c: Cliente) => void; compacto?: boolean }) {
  const [f, setF] = useState<Form>(deCliente(cliente ?? inicial));
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [buscandoCep, setBuscandoCep] = useState(false);
  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  const doc = digitos(f.cpf_cnpj);
  const pj = doc.length === 14;

  async function buscarCep() {
    const cep = digitos(f.cep);
    if (cep.length !== 8) return;
    setBuscandoCep(true);
    try {
      const r = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
      const j = await r.json();
      if (!j.erro) {
        setF((x) => ({
          ...x,
          endereco: j.logradouro || x.endereco,
          bairro: j.bairro || x.bairro,
          cidade: j.localidade || x.cidade,
          uf: j.uf || x.uf,
          codigo_municipio_ibge: j.ibge || x.codigo_municipio_ibge,
        }));
      }
    } catch {
      // sem internet ou CEP não encontrado: preenchimento manual
    } finally {
      setBuscandoCep(false);
    }
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    e.stopPropagation();
    setErro("");
    if (!f.nome.trim()) return setErro("Informe o nome.");
    if (doc && doc.length === 11 && !cpfValido(doc)) return setErro("CPF inválido. Confira os números.");
    if (doc && doc.length === 14 && !cnpjValido(doc)) return setErro("CNPJ inválido. Confira os números.");
    if (doc && doc.length !== 11 && doc.length !== 14) return setErro("CPF deve ter 11 dígitos e CNPJ 14.");
    setSalvando(true);
    const dados: Record<string, unknown> = {};
    CAMPOS.forEach((k) => (dados[k] = f[k].trim() === "" ? null : f[k].trim()));
    dados.cpf_cnpj = doc || null;
    const sb = supabaseBrowser();
    const q = cliente
      ? sb.from("clientes").update(dados).eq("id", cliente.id).select("*").single()
      : sb.from("clientes").insert(dados).select("*").single();
    const { data, error } = await q;
    setSalvando(false);
    if (error) {
      if (error.code === "23505") return setErro("Já existe um cliente com este CPF/CNPJ.");
      return setErro(mensagemErro(error));
    }
    aoSalvar(data as Cliente);
  }

  return (
    <form onSubmit={salvar} className="flex flex-col gap-3">
      <div className="grid gap-3 md:grid-cols-6">
        <Campo rotulo={pj ? "Razão social *" : "Nome *"} className="md:col-span-4">
          <Entrada value={f.nome} onChange={set("nome")} autoFocus required />
        </Campo>
        <Campo rotulo="CPF / CNPJ" className="md:col-span-2">
          <Entrada value={f.cpf_cnpj} onChange={set("cpf_cnpj")} onBlur={() => setF((x) => ({ ...x, cpf_cnpj: formatarDocumento(x.cpf_cnpj) }))} inputMode="numeric" />
        </Campo>
        {pj && (
          <Campo rotulo="Nome fantasia" className="md:col-span-4">
            <Entrada value={f.nome_fantasia} onChange={set("nome_fantasia")} />
          </Campo>
        )}
        <Campo rotulo={pj ? "Inscrição estadual" : "RG"} className="md:col-span-2">
          <Entrada value={f.rg_ie} onChange={set("rg_ie")} />
        </Campo>
        <Campo rotulo="Celular / WhatsApp" className="md:col-span-2">
          <Entrada value={f.celular} onChange={set("celular")} onBlur={() => setF((x) => ({ ...x, celular: formatarTelefone(x.celular) }))} inputMode="tel" placeholder="(62) 99999-9999" />
        </Campo>
        <Campo rotulo="Telefone" className="md:col-span-2">
          <Entrada value={f.telefone} onChange={set("telefone")} onBlur={() => setF((x) => ({ ...x, telefone: formatarTelefone(x.telefone) }))} inputMode="tel" />
        </Campo>
        <Campo rotulo="E-mail" className="md:col-span-2">
          <Entrada type="email" value={f.email} onChange={set("email")} />
        </Campo>
        <Campo rotulo="CEP" className="md:col-span-1">
          <div className="flex gap-1">
            <Entrada value={f.cep} onChange={set("cep")} onBlur={buscarCep} inputMode="numeric" maxLength={9} />
            <Botao type="button" variante="secundario" onClick={buscarCep} title="Buscar endereço pelo CEP" disabled={buscandoCep}>
              <Search size={14} />
            </Botao>
          </div>
        </Campo>
        <Campo rotulo="Endereço" className="md:col-span-4"><Entrada value={f.endereco} onChange={set("endereco")} /></Campo>
        <Campo rotulo="Número" className="md:col-span-1"><Entrada value={f.numero} onChange={set("numero")} /></Campo>
        <Campo rotulo="Complemento" className="md:col-span-2"><Entrada value={f.complemento} onChange={set("complemento")} /></Campo>
        <Campo rotulo="Bairro" className="md:col-span-2"><Entrada value={f.bairro} onChange={set("bairro")} /></Campo>
        <Campo rotulo="Cidade" className="md:col-span-1"><Entrada value={f.cidade} onChange={set("cidade")} /></Campo>
        <Campo rotulo="UF" className="md:col-span-1"><Entrada value={f.uf} onChange={set("uf")} maxLength={2} className="uppercase" /></Campo>
        {!compacto && (
          <>
            <Campo rotulo="Data de nascimento" className="md:col-span-2"><Entrada type="date" value={f.data_nascimento} onChange={set("data_nascimento")} /></Campo>
            <Campo rotulo="Cód. município (IBGE)" className="md:col-span-2" dica="Preenchido pelo CEP; usado na nota fiscal">
              <Entrada value={f.codigo_municipio_ibge} onChange={set("codigo_municipio_ibge")} inputMode="numeric" />
            </Campo>
            <Campo rotulo="Observações" className="md:col-span-6"><AreaTexto rows={2} value={f.observacoes} onChange={set("observacoes")} /></Campo>
          </>
        )}
      </div>
      <Aviso>{erro}</Aviso>
      <div className="flex justify-end">
        <Botao type="submit" disabled={salvando}>
          <Save size={16} /> {salvando ? "Salvando..." : "Salvar cliente"}
        </Botao>
      </div>
    </form>
  );
}
