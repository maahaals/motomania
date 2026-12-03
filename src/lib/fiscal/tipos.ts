export type TipoDoc = "nfe" | "nfce" | "nfse";
export type StatusDoc = "processando" | "autorizado" | "erro" | "cancelado";

export interface DocumentoFiscal {
  id: number;
  tipo: TipoDoc;
  rota: string;
  origem_tipo: "venda" | "os";
  origem_id: number;
  referencia: string;
  status: StatusDoc;
  ambiente: "homologacao" | "producao" | "simulacao";
  provedor: string;
  cliente_id: number | null;
  valor: number;
  numero: string | null;
  serie: string | null;
  chave: string | null;
  protocolo: string | null;
  codigo_verificacao: string | null;
  numero_dps: number | null;
  url_danfe: string | null;
  url_xml: string | null;
  mensagem: string | null;
  cancelado_em: string | null;
  motivo_cancelamento: string | null;
  created_at: string;
}

export const TIPOS_DOC: Record<TipoDoc, { rotulo: string; descricao: string }> = {
  nfce: { rotulo: "NFC-e", descricao: "Nota de consumidor (peças/produtos)" },
  nfe: { rotulo: "NF-e", descricao: "Nota fiscal de produtos com destinatário" },
  nfse: { rotulo: "NFS-e", descricao: "Nota de serviços (mão de obra)" },
};

export const STATUS_DOC: Record<StatusDoc, { rotulo: string; cor: "zinc" | "verde" | "amarelo" | "vermelho" | "azul" }> = {
  processando: { rotulo: "Processando", cor: "amarelo" },
  autorizado: { rotulo: "Autorizada", cor: "verde" },
  erro: { rotulo: "Rejeitada", cor: "vermelho" },
  cancelado: { rotulo: "Cancelada", cor: "zinc" },
};

export const AMBIENTES: Record<string, string> = {
  producao: "Produção",
  homologacao: "Homologação (sem valor fiscal)",
  simulacao: "Simulação (sem valor fiscal)",
};

export async function chamarApi<T>(url: string, corpo?: unknown): Promise<T> {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo ?? {}) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = new Error(j.erro ?? `Erro ${r.status}`) as Error & { problemas?: string[] };
    e.problemas = j.problemas;
    throw e;
  }
  return j as T;
}
