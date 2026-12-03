import type { FormaPagamento, StatusVenda, TipoVenda } from "./types";
import { dinheiro, quantidade } from "./utils";

export const FORMAS: Record<FormaPagamento, string> = {
  dinheiro: "Dinheiro",
  pix: "PIX",
  debito: "Cartão de débito",
  credito: "Cartão de crédito",
  boleto: "Boleto",
  outro: "Outro",
};

export const STATUS: Record<StatusVenda, { rotulo: string; cor: "zinc" | "verde" | "amarelo" | "vermelho" | "azul" }> = {
  aberto: { rotulo: "Aberto", cor: "zinc" },
  enviado: { rotulo: "Enviado", cor: "azul" },
  aprovado: { rotulo: "Aprovado", cor: "verde" },
  recusado: { rotulo: "Recusado", cor: "vermelho" },
  convertido: { rotulo: "Convertido em venda", cor: "verde" },
  finalizada: { rotulo: "Finalizada", cor: "verde" },
  cancelada: { rotulo: "Cancelada", cor: "vermelho" },
};

export const TIPOS_VENDA: Record<TipoVenda, string> = {
  venda: "Venda",
  direta: "Venda direta",
  orcamento: "Orçamento",
};

/** Só dígitos */
export const digitos = (v: string | null | undefined) => (v ?? "").replace(/\D/g, "");

export function formatarDocumento(v: string | null | undefined) {
  const d = digitos(v);
  if (d.length === 11) return d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
  if (d.length === 14) return d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");
  return v ?? "";
}

export function formatarTelefone(v: string | null | undefined) {
  const d = digitos(v);
  if (d.length === 11) return d.replace(/(\d{2})(\d{5})(\d{4})/, "($1) $2-$3");
  if (d.length === 10) return d.replace(/(\d{2})(\d{4})(\d{4})/, "($1) $2-$3");
  return v ?? "";
}

export function cpfValido(v: string) {
  const d = digitos(v);
  if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false;
  const calc = (n: number) => {
    let s = 0;
    for (let i = 0; i < n; i++) s += Number(d[i]) * (n + 1 - i);
    const r = (s * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return calc(9) === Number(d[9]) && calc(10) === Number(d[10]);
}

export function cnpjValido(v: string) {
  const d = digitos(v);
  if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false;
  const calc = (n: number) => {
    const pesos = n === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const s = pesos.reduce((acc, p, i) => acc + Number(d[i]) * p, 0);
    const r = s % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return calc(12) === Number(d[12]) && calc(13) === Number(d[13]);
}

/** Telefone no formato do WhatsApp (55 + DDD + número). Vazio se inválido. */
export function telefoneWhatsApp(v: string | null | undefined) {
  let d = digitos(v);
  if (d.startsWith("0")) d = d.replace(/^0+/, "");
  if (d.length === 10 || d.length === 11) d = "55" + d;
  return d.length >= 12 && d.length <= 13 ? d : "";
}

export interface ResumoOrcamento {
  numero: number;
  cliente?: string | null;
  telefone?: string | null;
  itens: { descricao: string; quantidade: number; total: number }[];
  total: number;
  validade?: string | null;
  link: string;
  loja: string;
}

export function mensagemOrcamento(o: ResumoOrcamento) {
  const primeiroNome = (o.cliente ?? "").trim().split(/\s+/)[0];
  const linhas = [
    `Olá${primeiroNome ? `, ${primeiroNome}` : ""}! Segue o orçamento nº ${o.numero} da *${o.loja}*:`,
    "",
    ...o.itens.map((i) => `• ${quantidade(i.quantidade)}x ${i.descricao} — ${dinheiro(i.total)}`),
    "",
    `*Total: ${dinheiro(o.total)}*`,
  ];
  if (o.validade) linhas.push(`Válido até ${new Date(o.validade + "T12:00:00").toLocaleDateString("pt-BR")}.`);
  linhas.push("", `Ver e baixar o PDF: ${o.link}`, "", "Qualquer dúvida é só chamar. Para aprovar, responda esta mensagem.");
  return linhas.join("\n");
}

export function linkWhatsApp(telefone: string | null | undefined, texto: string) {
  const tel = telefoneWhatsApp(telefone);
  return `https://wa.me/${tel}?text=${encodeURIComponent(texto)}`;
}
