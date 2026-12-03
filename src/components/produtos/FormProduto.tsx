"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Save } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Produto } from "@/lib/types";
import { dinheiro, mensagemErro, parseNumero } from "@/lib/utils";
import { Aviso, Botao, Campo, Cartao, Entrada, AreaTexto, Selecao } from "@/components/ui";
import { useGruposMarcas } from "./useOpcoes";
import { usePerfil } from "@/components/shell/PerfilContext";

type Form = Record<string, string | boolean>;

const vazio: Form = {
  descricao: "", codigo_barras: "", numero_fabricante: "", numero_original: "", grupo_id: "", marca_id: "",
  aplicacao: "", localizacao: "", unidade: "UN", preco_venda: "", preco_custo: "", estoque_atual: "",
  estoque_minimo: "", observacoes: "", ncm: "", cest: "", cfop: "", origem: "0", cst_csosn: "", ativo: true,
};

function deProduto(p: Produto): Form {
  const f: Form = { ...vazio };
  for (const k of Object.keys(vazio)) {
    const v = (p as unknown as Record<string, unknown>)[k];
    f[k] = typeof v === "boolean" ? v : v == null ? "" : String(v);
  }
  // valores no formato brasileiro (vírgula)
  f.preco_venda = Number(p.preco_venda).toFixed(2).replace(".", ",");
  f.preco_custo = Number(p.preco_custo).toFixed(2).replace(".", ",");
  f.estoque_minimo = String(Number(p.estoque_minimo)).replace(".", ",");
  return f;
}

export function FormProduto({ produto }: { produto?: Produto }) {
  const router = useRouter();
  const { pode } = usePerfil();
  const podeEditar = pode("admin", "gerente", "balcao");
  const { grupos, marcas, recarregar } = useGruposMarcas();
  const [f, setF] = useState<Form>(produto ? deProduto(produto) : vazio);
  const [erro, setErro] = useState("");
  const [ok, setOk] = useState("");
  const [salvando, setSalvando] = useState(false);

  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setF((x) => ({ ...x, [k]: e.target.type === "checkbox" ? (e.target as HTMLInputElement).checked : e.target.value }));
  const txt = (k: string) => String(f[k] ?? "");

  const custo = parseNumero(txt("preco_custo"));
  const venda = parseNumero(txt("preco_venda"));
  const margem = custo > 0 ? ((venda - custo) / custo) * 100 : null;

  async function novaOpcao(tabela: "grupos" | "marcas") {
    const nome = window.prompt(tabela === "grupos" ? "Nome do novo grupo:" : "Nome da nova marca:");
    if (!nome?.trim()) return;
    const { data, error } = await supabaseBrowser().from(tabela).insert({ nome: nome.trim() }).select("id").single();
    if (error) return setErro(mensagemErro(error));
    recarregar();
    setF((x) => ({ ...x, [tabela === "grupos" ? "grupo_id" : "marca_id"]: String(data.id) }));
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    setOk("");
    if (!txt("descricao").trim()) return setErro("Informe a descrição.");
    setSalvando(true);
    const nulo = (k: string) => (txt(k).trim() === "" ? null : txt(k).trim());
    const dados: Record<string, unknown> = {
      descricao: txt("descricao").trim(),
      numero_fabricante: nulo("numero_fabricante"),
      numero_original: nulo("numero_original"),
      grupo_id: f.grupo_id ? Number(f.grupo_id) : null,
      marca_id: f.marca_id ? Number(f.marca_id) : null,
      aplicacao: nulo("aplicacao"),
      localizacao: nulo("localizacao")?.toUpperCase() ?? null,
      unidade: txt("unidade").trim().toUpperCase() || "UN",
      preco_venda: venda,
      preco_custo: custo,
      estoque_minimo: parseNumero(txt("estoque_minimo")),
      observacoes: nulo("observacoes"),
      ncm: nulo("ncm"),
      cest: nulo("cest"),
      cfop: nulo("cfop"),
      origem: Number(f.origem || 0),
      cst_csosn: nulo("cst_csosn"),
      ativo: !!f.ativo,
    };
    if (txt("codigo_barras").trim()) dados.codigo_barras = txt("codigo_barras").trim();
    const sb = supabaseBrowser();
    if (produto) {
      const { error } = await sb.from("produtos").update(dados).eq("id", produto.id);
      setSalvando(false);
      if (error) return setErro(mensagemErro(error));
      setOk("Produto salvo.");
      router.refresh();
    } else {
      dados.estoque_atual = parseNumero(txt("estoque_atual"));
      const { data, error } = await sb.from("produtos").insert(dados).select("id").single();
      setSalvando(false);
      if (error) return setErro(mensagemErro(error));
      router.push(`/estoque/produtos/${data.id}?novo=1`);
    }
  }

  return (
    <form onSubmit={salvar} className="flex flex-col gap-4">
      <fieldset disabled={!podeEditar} className="flex flex-col gap-4">
      <Cartao titulo="Identificação">
        <div className="grid gap-3 md:grid-cols-6">
          <Campo rotulo="Descrição *" className="md:col-span-6">
            <Entrada value={txt("descricao")} onChange={set("descricao")} required autoFocus={!produto} maxLength={120} />
          </Campo>
          <Campo rotulo="Código de barras" className="md:col-span-2" dica={produto ? undefined : "Deixe em branco para o sistema gerar"}>
            <Entrada value={txt("codigo_barras")} onChange={set("codigo_barras")} className="font-mono" placeholder="Bipe o código de fábrica" />
          </Campo>
          <Campo rotulo="Nº Fabricante" className="md:col-span-2">
            <Entrada value={txt("numero_fabricante")} onChange={set("numero_fabricante")} className="font-mono" />
          </Campo>
          <Campo rotulo="Nº Original" className="md:col-span-2">
            <Entrada value={txt("numero_original")} onChange={set("numero_original")} className="font-mono" />
          </Campo>
          <Campo rotulo="Grupo" className="md:col-span-2">
            <div className="flex gap-1">
              <Selecao value={txt("grupo_id")} onChange={set("grupo_id")}>
                <option value="">—</option>
                {grupos.map((g) => <option key={g.id} value={g.id}>{g.nome}</option>)}
              </Selecao>
              <Botao type="button" variante="secundario" onClick={() => novaOpcao("grupos")} title="Novo grupo"><Plus size={16} /></Botao>
            </div>
          </Campo>
          <Campo rotulo="Marca" className="md:col-span-2">
            <div className="flex gap-1">
              <Selecao value={txt("marca_id")} onChange={set("marca_id")}>
                <option value="">—</option>
                {marcas.map((g) => <option key={g.id} value={g.id}>{g.nome}</option>)}
              </Selecao>
              <Botao type="button" variante="secundario" onClick={() => novaOpcao("marcas")} title="Nova marca"><Plus size={16} /></Botao>
            </div>
          </Campo>
          <Campo rotulo="Localização" className="md:col-span-1">
            <Entrada value={txt("localizacao")} onChange={set("localizacao")} placeholder="P4B1" className="uppercase" />
          </Campo>
          <Campo rotulo="Unidade" className="md:col-span-1">
            <Entrada value={txt("unidade")} onChange={set("unidade")} className="uppercase" maxLength={6} />
          </Campo>
          <Campo rotulo="Utilização / Aplicação (motos compatíveis)" className="md:col-span-6">
            <AreaTexto rows={2} value={txt("aplicacao")} onChange={set("aplicacao")} placeholder="Ex.: CG Titan 150 2004 a 2008, Fan 150" />
          </Campo>
        </div>
      </Cartao>

      <Cartao titulo="Preços e estoque">
        <div className="grid gap-3 md:grid-cols-5">
          <Campo rotulo="Preço de custo">
            <Entrada inputMode="decimal" value={txt("preco_custo")} onChange={set("preco_custo")} placeholder="0,00" />
          </Campo>
          <Campo rotulo="Valor de venda *" dica={margem != null ? `Margem: ${margem.toFixed(1)}% · lucro ${dinheiro(venda - custo)}` : undefined}>
            <Entrada inputMode="decimal" value={txt("preco_venda")} onChange={set("preco_venda")} placeholder="0,00" className="font-semibold" />
          </Campo>
          {!produto && (
            <Campo rotulo="Saldo inicial" dica="Gera movimento de entrada">
              <Entrada inputMode="decimal" value={txt("estoque_atual")} onChange={set("estoque_atual")} placeholder="0" />
            </Campo>
          )}
          <Campo rotulo="Estoque mínimo">
            <Entrada inputMode="decimal" value={txt("estoque_minimo")} onChange={set("estoque_minimo")} placeholder="0" />
          </Campo>
          <label className="flex items-center gap-2 self-end pb-2 text-sm">
            <input type="checkbox" checked={!!f.ativo} onChange={set("ativo")} /> Produto ativo
          </label>
        </div>
      </Cartao>

      <Cartao titulo="Dados fiscais (para emissão de nota)">
        <div className="grid gap-3 md:grid-cols-5">
          <Campo rotulo="NCM"><Entrada value={txt("ncm")} onChange={set("ncm")} maxLength={8} inputMode="numeric" /></Campo>
          <Campo rotulo="CEST"><Entrada value={txt("cest")} onChange={set("cest")} maxLength={7} inputMode="numeric" /></Campo>
          <Campo rotulo="CFOP"><Entrada value={txt("cfop")} onChange={set("cfop")} maxLength={4} inputMode="numeric" placeholder="5102" /></Campo>
          <Campo rotulo="Origem">
            <Selecao value={txt("origem")} onChange={set("origem")}>
              <option value="0">0 - Nacional</option>
              <option value="1">1 - Estrangeira (importação direta)</option>
              <option value="2">2 - Estrangeira (mercado interno)</option>
              <option value="3">3 - Nacional, conteúdo import. &gt; 40%</option>
              <option value="5">5 - Nacional, conteúdo import. ≤ 40%</option>
              <option value="8">8 - Nacional, conteúdo import. &gt; 70%</option>
            </Selecao>
          </Campo>
          <Campo rotulo="CST / CSOSN"><Entrada value={txt("cst_csosn")} onChange={set("cst_csosn")} maxLength={3} placeholder="102" /></Campo>
          <Campo rotulo="Observações" className="md:col-span-5">
            <AreaTexto rows={2} value={txt("observacoes")} onChange={set("observacoes")} />
          </Campo>
        </div>
      </Cartao>
      </fieldset>

      <Aviso>{erro}</Aviso>
      <Aviso tipo="ok">{ok}</Aviso>
      {podeEditar && (
        <div className="flex justify-end">
          <Botao type="submit" tamanho="lg" disabled={salvando}>
            <Save size={18} /> {salvando ? "Salvando..." : "Salvar produto"}
          </Botao>
        </div>
      )}
    </form>
  );
}
