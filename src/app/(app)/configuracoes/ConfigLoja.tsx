"use client";
import { useState } from "react";
import { Save } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { Aviso, Botao, Campo, Cartao, Entrada, Selecao } from "@/components/ui";
import { mensagemErro, parseNumero } from "@/lib/utils";

type Config = Record<string, unknown> & { parametros: Record<string, unknown>; fiscal?: Record<string, unknown> };
export interface StatusProvedor { provedor: string | null; ambiente: string; pronto: boolean; falta?: string }

const REGIMES: [number, string][] = [[1, "Simples Nacional"], [2, "Simples Nacional – excesso de sublimite"], [3, "Regime normal"], [4, "MEI"]];
const AMB: Record<string, string> = { producao: "Produção", homologacao: "Homologação (testes, sem valor fiscal)", simulacao: "Simulação (sem valor fiscal)" };

const CAMPOS: [string, string, string?][] = [
  ["razao_social", "Razão social", "md:col-span-3"], ["nome_fantasia", "Nome fantasia", "md:col-span-3"],
  ["cnpj", "CNPJ", "md:col-span-2"], ["inscricao_estadual", "Inscrição estadual", "md:col-span-2"], ["inscricao_municipal", "Inscrição municipal", "md:col-span-2"],
  ["endereco", "Endereço", "md:col-span-3"], ["numero", "Número"], ["bairro", "Bairro", "md:col-span-2"],
  ["cidade", "Cidade", "md:col-span-2"], ["uf", "UF"], ["cep", "CEP"], ["codigo_municipio_ibge", "Cód. município (IBGE)", "md:col-span-2"],
  ["telefone", "Telefone", "md:col-span-2"], ["whatsapp", "WhatsApp", "md:col-span-2"], ["email", "E-mail", "md:col-span-2"],
];

export function ConfigLoja({ config, provedor }: { config: Config | null; provedor: StatusProvedor }) {
  const [f, setF] = useState<Config>(config ?? ({ parametros: {} } as Config));
  const [msg, setMsg] = useState("");
  const [erro, setErro] = useState("");
  const p = f.parametros ?? {};
  const setP = (k: string, v: unknown) => setF((x) => ({ ...x, parametros: { ...x.parametros, [k]: v } }));
  const fi = f.fiscal ?? {};
  const setFi = (k: string, v: unknown) => setF((x) => ({ ...x, fiscal: { ...(x.fiscal ?? {}), [k]: v } }));
  const txt = (k: string, rot: string, cls?: string, dica?: string) => (
    <Campo rotulo={rot} className={cls} dica={dica}>
      <Entrada value={String(fi[k] ?? "")} onChange={(e) => setFi(k, e.target.value)} />
    </Campo>
  );

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setMsg("");
    setErro("");
    const dados: Record<string, unknown> = { parametros: f.parametros, ...(f.fiscal ? { fiscal: f.fiscal } : {}) };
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
      <Cartao titulo="Dados fiscais (notas de saída)">
        <div className="mb-3 rounded-lg border p-3 text-sm">
          <b>Provedor de emissão: </b>
          {provedor.pronto ? (
            <span className="text-green-700">{provedor.provedor === "focusnfe" ? "Focus NFe" : provedor.provedor} — {AMB[provedor.ambiente]}</span>
          ) : (
            <span className="text-amber-700">não configurado. {provedor.falta}</span>
          )}
          <p className="mt-1 text-xs text-zinc-500">
            O provedor, o ambiente e o token ficam nas variáveis do servidor (FISCAL_PROVEDOR, FISCAL_AMBIENTE, FOCUS_NFE_TOKEN), definidas na implantação.
            O certificado digital A1 e o CSC da NFC-e são cadastrados no painel do provedor.
          </p>
        </div>
        <div className="grid gap-3 md:grid-cols-6">
          <Campo rotulo="Regime tributário" className="md:col-span-2">
            <Selecao value={String(fi.regime_tributario ?? 1)} onChange={(e) => setFi("regime_tributario", Number(e.target.value))}>
              {REGIMES.map(([v, r]) => <option key={v} value={v}>{r}</option>)}
            </Selecao>
          </Campo>
          {txt("natureza_operacao", "Natureza da operação", "md:col-span-2")}
          {txt("cfop_dentro_estado", "CFOP no estado", undefined, "Ex.: 5102 ou 5405")}
          {txt("cfop_fora_estado", "CFOP fora do estado", undefined, "Ex.: 6102")}
          {txt("icms_situacao_padrao", "CSOSN/CST ICMS padrão", "md:col-span-2", "Usado quando o produto não tem o seu")}
          {txt("pis_cofins_situacao", "CST PIS/COFINS", "md:col-span-2")}
          <div className="md:col-span-2" />
          {txt("informacoes_complementares", "Informações complementares (todas as notas)", "md:col-span-6")}
          <div className="md:col-span-6 mt-2 border-t pt-2 text-xs font-semibold uppercase text-zinc-500">NFS-e (serviços)</div>
          <Campo rotulo="Padrão da NFS-e" className="md:col-span-2">
            <Selecao value={String(fi.nfse_layout ?? "nacional")} onChange={(e) => setFi("nfse_layout", e.target.value)}>
              <option value="nacional">Padrão nacional (DPS)</option>
              <option value="municipal">Layout da prefeitura</option>
            </Selecao>
          </Campo>
          {txt("nfse_codigo_tributacao_nacional", "Cód. tributação nacional", "md:col-span-2", "6 dígitos. 140101 = manutenção de veículos")}
          {txt("nfse_item_lista_servico", "Item LC 116", "md:col-span-2", "Ex.: 14.01")}
          {txt("nfse_codigo_tributario_municipio", "Cód. tributário do município", "md:col-span-2")}
          {txt("nfse_codigo_cnae", "CNAE", "md:col-span-2")}
          <Campo rotulo="Alíquota ISS (%)">
            <Entrada inputMode="decimal" value={String(fi.nfse_aliquota_iss ?? "")} onChange={(e) => setFi("nfse_aliquota_iss", parseNumero(e.target.value))} />
          </Campo>
          <Campo rotulo="Série da DPS">
            <Entrada inputMode="numeric" value={String(fi.nfse_serie_dps ?? "")} onChange={(e) => setFi("nfse_serie_dps", parseNumero(e.target.value))} />
          </Campo>
          <label className="flex items-center gap-2 text-sm md:col-span-6">
            <input type="checkbox" checked={fi.nfse_incluir_extras !== false} onChange={(e) => setFi("nfse_incluir_extras", e.target.checked)} />
            Incluir deslocamento, guincho e outros na NFS-e
          </label>
          <p className="text-xs text-zinc-500 md:col-span-6">
            Para emitir NF-e/NFC-e, cada produto precisa de NCM (e CEST quando houver ST). A NF-e exige cliente com CPF/CNPJ e endereço completo.
            Confira os códigos com o contador e teste em homologação antes de passar para produção.
          </p>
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
