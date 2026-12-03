import { dinheiro, quantidade } from "./utils";

export type StatusOS = "aguardando_autorizacao" | "em_andamento" | "aguardando_peca" | "pronta" | "entregue" | "cancelada";
export type Prioridade = "baixa" | "normal" | "alta" | "urgente";
export type Cobranca = "hora" | "servico";

export const STATUS_OS: Record<StatusOS, { rotulo: string; cor: "zinc" | "verde" | "amarelo" | "vermelho" | "azul" }> = {
  aguardando_autorizacao: { rotulo: "Aguardando autorização", cor: "amarelo" },
  em_andamento: { rotulo: "Em andamento", cor: "azul" },
  aguardando_peca: { rotulo: "Aguardando peça", cor: "amarelo" },
  pronta: { rotulo: "Pronta", cor: "verde" },
  entregue: { rotulo: "Entregue", cor: "zinc" },
  cancelada: { rotulo: "Cancelada", cor: "vermelho" },
};

export const PRIORIDADES: Record<Prioridade, { rotulo: string; cor: "zinc" | "verde" | "amarelo" | "vermelho" | "azul" }> = {
  baixa: { rotulo: "Baixa", cor: "zinc" },
  normal: { rotulo: "Normal", cor: "azul" },
  alta: { rotulo: "Alta", cor: "amarelo" },
  urgente: { rotulo: "Urgente", cor: "vermelho" },
};

export const COBRANCAS: Record<Cobranca, string> = { hora: "Por hora", servico: "Por serviço" };

export interface Tecnico {
  id: number;
  nome: string;
  perfil_id: string | null;
  telefone: string | null;
  comissao_servico_pct: number;
  comissao_peca_pct: number;
  ativo: boolean;
}

export interface ServicoPadrao {
  id: number;
  descricao: string;
  cobranca: Cobranca;
  valor: number;
  tempo_estimado: number | null;
  codigo_lc116: string | null;
  ativo: boolean;
}

export interface Veiculo {
  id: number;
  cliente_id: number;
  modelo: string;
  ano: string | null;
  marca: string | null;
  placa: string | null;
  chassi: string | null;
  cor: string | null;
  km: number | null;
}

export interface OrdemServico {
  id: number;
  numero: number;
  status: StatusOS;
  prioridade: Prioridade;
  cliente_id: number;
  veiculo_id: number | null;
  veiculo_modelo: string | null;
  veiculo_ano: string | null;
  veiculo_marca: string | null;
  veiculo_placa: string | null;
  veiculo_chassi: string | null;
  veiculo_cor: string | null;
  veiculo_km: number | null;
  acessorios: string | null;
  observacoes: string | null;
  defeito: string | null;
  laudo: string | null;
  tecnico_id: number | null;
  entrada_em: string;
  pronto_previsao: string | null;
  pronto_em: string | null;
  saida_em: string | null;
  garantia_ate: string | null;
  autorizada_em: string | null;
  estoque_baixado: boolean;
  total_mao_obra: number;
  total_pecas: number;
  deslocamento: number;
  guincho: number;
  outros: number;
  desconto_itens: number;
  desconto: number;
  total: number;
  adiantamento: number;
  token_publico: string;
  cancelada_em: string | null;
  motivo_cancelamento: string | null;
  created_at: string;
}

export interface OsServico {
  id: number;
  ordem: number;
  servico_id: number | null;
  descricao: string;
  cobranca: Cobranca;
  data: string;
  quantidade: number;
  hora_termino: string | null;
  valor_unitario: number;
  desconto: number;
  total: number;
  tecnico_id: number;
}

export interface OsPeca {
  id: number;
  ordem: number;
  produto_id: number;
  descricao: string;
  codigo_barras: string | null;
  numero_fabricante: string | null;
  unidade: string;
  quantidade: number;
  preco_unitario: number;
  desconto: number;
  total: number;
  tecnico_id: number;
}

export interface OsPagamento {
  id: number;
  forma: string;
  valor: number;
  parcelas: number;
  adiantamento: boolean;
  created_at: string;
}

export interface OsHistorico {
  id: number;
  status_anterior: StatusOS | null;
  status_novo: StatusOS | null;
  observacao: string | null;
  created_at: string;
  usuario_id: string | null;
}

export const veiculoTexto = (o: Pick<OrdemServico, "veiculo_modelo" | "veiculo_ano" | "veiculo_placa">) =>
  [o.veiculo_modelo, o.veiculo_ano].filter(Boolean).join(" ") + (o.veiculo_placa ? ` · ${formatarPlaca(o.veiculo_placa)}` : "");

/** ABC1D23 -> ABC-1D23 */
export function formatarPlaca(p: string | null | undefined) {
  const s = (p ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return s.length === 7 ? `${s.slice(0, 3)}-${s.slice(3)}` : s;
}

export interface ResumoOS {
  numero: number;
  cliente: string;
  veiculo: string;
  status: StatusOS;
  servicos: { descricao: string; total: number }[];
  pecas: { descricao: string; quantidade: number; total: number }[];
  total: number;
  adiantamento: number;
  link: string;
  loja: string;
}

/** Mensagem do WhatsApp com o orçamento/situação da O.S. */
export function mensagemOS(r: ResumoOS) {
  const linhas = [
    `Olá, ${r.cliente.split(" ")[0]}! Aqui é da *${r.loja}*.`,
    "",
    `*Ordem de Serviço nº ${r.numero}* — ${r.veiculo}`,
    `Situação: ${STATUS_OS[r.status].rotulo}`,
  ];
  if (r.servicos.length) {
    linhas.push("", "*Mão de obra*");
    r.servicos.forEach((s) => linhas.push(`• ${s.descricao}: ${dinheiro(s.total)}`));
  }
  if (r.pecas.length) {
    linhas.push("", "*Peças*");
    r.pecas.forEach((p) => linhas.push(`• ${quantidade(p.quantidade)}x ${p.descricao}: ${dinheiro(p.total)}`));
  }
  linhas.push("", `*Total: ${dinheiro(r.total)}*`);
  if (r.adiantamento > 0) linhas.push(`Adiantamento: ${dinheiro(r.adiantamento)} · Restante: ${dinheiro(r.total - r.adiantamento)}`);
  linhas.push("", `Detalhes: ${r.link}`);
  if (r.status === "aguardando_autorizacao") linhas.push("", "Podemos seguir com o serviço? Responda esta mensagem para autorizar.");
  return linhas.join("\n");
}
