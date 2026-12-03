export type StatusNota = "resumo" | "pendente" | "importada" | "ignorada";
export type AcaoItem = "vincular" | "novo" | "ignorar";

export const STATUS_NOTA: Record<StatusNota, { rotulo: string; cor: "zinc" | "verde" | "amarelo" | "vermelho" | "azul" }> = {
  resumo: { rotulo: "Baixar XML", cor: "azul" },
  pendente: { rotulo: "Conferir", cor: "amarelo" },
  importada: { rotulo: "Importada", cor: "verde" },
  ignorada: { rotulo: "Ignorada", cor: "zinc" },
};

export const SUGESTOES: Record<string, string> = {
  fornecedor: "Vínculo memorizado deste fornecedor",
  codigo_barras: "Mesmo código de barras",
  numero_fabricante: "Código igual ao nº do fabricante",
};

export interface NotaEntrada {
  id: number;
  chave: string;
  numero: number | null;
  serie: number | null;
  emissao: string | null;
  natureza_operacao: string | null;
  fornecedor_id: number | null;
  emitente_cnpj: string | null;
  emitente_nome: string | null;
  destinatario_cnpj: string | null;
  valor_produtos: number;
  valor_frete: number;
  valor_seguro: number;
  valor_desconto: number;
  valor_outros: number;
  valor_ipi: number;
  valor_icms_st: number;
  valor_total: number;
  status: StatusNota;
  origem: "xml" | "sefaz";
  situacao_sefaz: string | null;
  manifestacao: string | null;
  observacoes: string | null;
  importada_em: string | null;
}

export interface ItemNota {
  id: number;
  n_item: number;
  codigo_fornecedor: string;
  ean: string | null;
  descricao: string;
  ncm: string | null;
  cfop: string | null;
  unidade: string | null;
  quantidade: number;
  valor_unitario: number;
  valor_total: number;
  custo_total: number;
  produto_id: number | null;
  fator_conversao: number;
  acao: AcaoItem | null;
  sugestao: string | null;
}

/** Preço sugerido: custo + margem, arredondado para cima em 0,10 */
export const precoSugerido = (custo: number, markup: number) => Math.ceil(custo * (1 + markup / 100) * 10) / 10;
