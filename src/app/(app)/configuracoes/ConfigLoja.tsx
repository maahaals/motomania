"use client";
import { useState } from "react";
import { Save } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { Aviso, Botao, Campo, Cartao, Entrada } from "@/components/ui";
import { mensagemErro, parseNumero } from "@/lib/utils";

type Config = Record<string, unknown> & { parametros: Record<string, unknown> };

const CAMPOS: [string, string, string?][] = [
  ["razao_social", "Razão social", "md:col-span-3"], ["nome_fantasia", "Nome fantasia", "md:col-span-3"],
  ["cnpj", "CNPJ", "md:col-span-2"], ["inscricao_estadual", "Inscrição estadual", "md:col-span-2"], ["inscricao_municipal", "Inscrição municipal", "md:col-span-2"],
  ["endereco", "Endereço", "md:col-span-3"], ["numero", "Número"], ["bairro", "Bairro", "md:col-span-2"],
  ["cidade", "Cidade", "md:col-span-2"], ["uf", "UF"], ["cep", "CEP"], ["codigo_municipio_ibge", "Cód. município (IBGE)", "md:col-span-2"],
  ["telefone", "Telefone", "md:col-span-2"], ["whatsapp", "WhatsApp", "md:col-span-2"], ["email", "E-mail", "md:col-span-2"],
];

export function ConfigLoja({ config }: { config: Config | null }) {
  const [f, setF] = useState<Config>(config ?? ({ parametros: {} } as Config));
  const [msg, setMsg] = useState("");
  const [erro, setErro] = useState("");
  const p = f.parametros ?? {};
  const setP = (k: string, v: unknown) => setF((x) => ({ ...x, parametros: { ...x.parametros, [k]: v } }));

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setMsg("");
    setErro("");
    const dados: Record<string, unknown> = { parametros: f.parametros };
    CAMPOS.forEach(([k]) => (dados[k] = (f[k] as string)?.toString().trim() || null));
    dados.razao_social ||= "Motomania";
    dados.nome_fantasia ||= "Motomania";
    const { error } = await supabaseBrowser().from("configuracoes").update(dados).eq("id", 1);
    if (error) setErro(mensagemErro(error));
    else setMsg("Configurações salvas.");
  }

  return (
    <form onSubmit={salvar} className="flex flex-col gap-4">
      <Cartao titulo="Dados da loja (usados em orçamentos, O.S. e notas fiscais)">
        <div className="grid gap-3 md:grid-cols-6">
          {CAMPOS.map(([k, rot, cls]) => (
            <Campo key={k} rotulo={rot} className={cls}>
              <Entrada value={(f[k] as string) ?? ""} onChange={(e) => setF((x) => ({ ...x, [k]: e.target.value }))} />
            </Campo>
          ))}
        </div>
      </Cartao>
      <Cartao titulo="Parâmetros de operação">
        <div className="grid gap-3 md:grid-cols-3">
          <label className="flex items-center gap-2 text-sm md:col-span-3">
            <input type="checkbox" checked={!!p.bloquear_estoque_negativo} onChange={(e) => setP("bloquear_estoque_negativo", e.target.checked)} />
            Bloquear venda / baixa de peça sem saldo em estoque
          </label>
          <Campo rotulo="Garantia padrão da O.S. (dias)">
            <Entrada inputMode="numeric" value={String(p.garantia_dias_padrao ?? "")} onChange={(e) => setP("garantia_dias_padrao", parseNumero(e.target.value))} />
          </Campo>
          <Campo rotulo="Validade do orçamento (dias)">
            <Entrada inputMode="numeric" value={String(p.validade_orcamento_dias ?? "")} onChange={(e) => setP("validade_orcamento_dias", parseNumero(e.target.value))} />
          </Campo>
          <Campo rotulo="Desconto máximo no balcão (%)">
            <Entrada inputMode="decimal" value={String(p.desconto_max_percentual_balcao ?? "")} onChange={(e) => setP("desconto_max_percentual_balcao", parseNumero(e.target.value))} />
          </Campo>
          <Campo rotulo="Margem padrão p/ produto novo da nota (%)">
            <Entrada inputMode="decimal" value={String(p.markup_padrao ?? "")} onChange={(e) => setP("markup_padrao", parseNumero(e.target.value))} />
          </Campo>
        </div>
      </Cartao>
      <Aviso tipo="ok">{msg}</Aviso>
      <Aviso>{erro}</Aviso>
      <div className="flex justify-end">
        <Botao type="submit"><Save size={16} /> Salvar configurações</Botao>
      </div>
    </form>
  );
}
