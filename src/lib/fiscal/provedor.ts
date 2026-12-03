import "server-only";

/**
 * Camada de integração com o provedor de emissão fiscal.
 *
 * O provedor é escolhido nas variáveis de ambiente do servidor (Vercel):
 *   FISCAL_PROVEDOR = focusnfe | simulacao      (vazio = fiscal desligado)
 *   FISCAL_AMBIENTE = homologacao | producao    (padrão: homologacao)
 *   FOCUS_NFE_TOKEN = token da empresa no painel da Focus NFe
 *
 * O token nunca vai para o navegador nem para o banco.
 * Para usar outro provedor, implemente a interface ProvedorFiscal.
 */

export type TipoDocumento = "nfe" | "nfce" | "nfse";
/** Rota do documento no provedor: NFS-e municipal (nfse) ou padrão nacional (nfsen). */
export type Rota = "nfe" | "nfce" | "nfse" | "nfsen";
export type Ambiente = "homologacao" | "producao" | "simulacao";
export type StatusDocumento = "processando" | "autorizado" | "erro" | "cancelado";

export interface RespostaDocumento {
  status: StatusDocumento;
  numero?: string | null;
  serie?: string | null;
  chave?: string | null;
  protocolo?: string | null;
  codigo_verificacao?: string | null;
  mensagem?: string | null;
  url_danfe?: string | null;
  url_xml?: string | null;
  bruto?: unknown;
}

export interface ResumoRecebida {
  chave: string;
  emitente_cnpj: string | null;
  emitente_nome: string | null;
  emissao: string | null;
  valor_total: number;
  situacao: string | null;
  manifestacao: string | null;
  completa: boolean;
}

export interface ProvedorFiscal {
  nome: string;
  ambiente: Ambiente;
  emitir(rota: Rota, ref: string, payload: unknown): Promise<RespostaDocumento>;
  consultar(rota: Rota, ref: string): Promise<RespostaDocumento>;
  cancelar(rota: Rota, ref: string, justificativa: string): Promise<RespostaDocumento>;
  /** NF-e emitidas contra o CNPJ da loja (Distribuição DF-e) a partir da versão informada. */
  listarRecebidas(cnpj: string, versao: number): Promise<{ notas: ResumoRecebida[]; versao: number; total: number }>;
  manifestarCiencia(chave: string): Promise<void>;
  baixarXmlRecebida(chave: string): Promise<string>;
}

export class ErroProvedor extends Error {
  constructor(mensagem: string, public status?: number, public detalhes?: unknown) {
    super(mensagem);
  }
}

export function provedorConfigurado(): { provedor: string | null; ambiente: Ambiente; pronto: boolean; falta?: string } {
  const provedor = (process.env.FISCAL_PROVEDOR || "").trim().toLowerCase() || null;
  const ambiente = provedor === "simulacao" ? "simulacao" : process.env.FISCAL_AMBIENTE === "producao" ? "producao" : "homologacao";
  if (!provedor) return { provedor, ambiente, pronto: false, falta: "Provedor fiscal não configurado (variável FISCAL_PROVEDOR)." };
  if (provedor === "focusnfe" && !process.env.FOCUS_NFE_TOKEN) return { provedor, ambiente, pronto: false, falta: "Token da Focus NFe não configurado (FOCUS_NFE_TOKEN)." };
  if (!["focusnfe", "simulacao"].includes(provedor)) return { provedor, ambiente, pronto: false, falta: `Provedor "${provedor}" não suportado.` };
  return { provedor, ambiente, pronto: true };
}

export function provedorFiscal(): ProvedorFiscal {
  const cfg = provedorConfigurado();
  if (!cfg.pronto) throw new ErroProvedor(cfg.falta!);
  if (cfg.provedor === "simulacao") return new Simulacao();
  return new FocusNFe(process.env.FOCUS_NFE_TOKEN!, cfg.ambiente as "homologacao" | "producao");
}

// ---------------------------------------------------------------------------------------------
// Focus NFe (API v2) — https://doc.focusnfe.com.br
// ---------------------------------------------------------------------------------------------

function statusFocus(s: unknown): StatusDocumento {
  switch (String(s ?? "")) {
    case "autorizado": return "autorizado";
    case "cancelado": return "cancelado";
    case "processando_autorizacao":
    case "processando": return "processando";
    default: return "erro";
  }
}

function mensagemFocus(j: Record<string, unknown>): string | null {
  const erros = Array.isArray(j.erros) ? (j.erros as { mensagem?: string; campo?: string }[]) : [];
  const partes = [
    j.mensagem_sefaz && `${j.status_sefaz ? j.status_sefaz + " - " : ""}${j.mensagem_sefaz}`,
    ...erros.map((e) => [e.campo, e.mensagem].filter(Boolean).join(": ")),
    !erros.length && !j.mensagem_sefaz ? j.mensagem : null,
  ].filter(Boolean);
  return partes.length ? partes.join(" | ") : null;
}

class FocusNFe implements ProvedorFiscal {
  nome = "Focus NFe";
  private base: string;
  constructor(private token: string, public ambiente: "homologacao" | "producao") {
    this.base = ambiente === "producao" ? "https://api.focusnfe.com.br" : "https://homologacao.focusnfe.com.br";
  }

  private async req(metodo: string, caminho: string, corpo?: unknown, aceitar = "application/json") {
    const r = await fetch(this.base + caminho, {
      method: metodo,
      headers: {
        Authorization: "Basic " + Buffer.from(`${this.token}:`).toString("base64"),
        Accept: aceitar,
        ...(corpo !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: corpo !== undefined ? JSON.stringify(corpo) : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(60_000),
    });
    return r;
  }

  private async json(r: Response): Promise<Record<string, unknown>> {
    const t = await r.text();
    try {
      return t ? JSON.parse(t) : {};
    } catch {
      return { mensagem: t.slice(0, 500) };
    }
  }

  private url(caminho: unknown) {
    const c = typeof caminho === "string" ? caminho : null;
    if (!c) return null;
    return c.startsWith("http") ? c : this.base + c;
  }

  private resposta(j: Record<string, unknown>, rota: Rota): RespostaDocumento {
    const servico = rota === "nfse" || rota === "nfsen";
    return {
      status: statusFocus(j.status),
      numero: (j.numero as string) ?? null,
      serie: (j.serie as string) ?? null,
      chave: ((j.chave_nfe ?? j.chave_nfse ?? j.chave) as string) ?? null,
      protocolo: (j.protocolo as string) ?? (j.numero_protocolo as string) ?? null,
      codigo_verificacao: (j.codigo_verificacao as string) ?? null,
      mensagem: mensagemFocus(j),
      url_danfe: servico ? this.url(j.url_danfse ?? j.url ?? j.caminho_danfe) : this.url(j.caminho_danfe),
      url_xml: this.url(j.caminho_xml_nota_fiscal ?? j.caminho_xml),
      bruto: j,
    };
  }

  async emitir(rota: Rota, ref: string, payload: unknown): Promise<RespostaDocumento> {
    const r = await this.req("POST", `/v2/${rota}?ref=${encodeURIComponent(ref)}`, payload);
    const j = await this.json(r);
    if (r.status === 401) throw new ErroProvedor("Token da Focus NFe recusado. Confira FOCUS_NFE_TOKEN e o ambiente.", 401, j);
    if (r.status >= 400 && r.status !== 422) throw new ErroProvedor(mensagemFocus(j) ?? `Erro ${r.status} no provedor fiscal.`, r.status, j);
    if (r.status === 422) {
      // já enviada antes com esta referência: consulta a situação
      if (j.codigo === "already_processed" || j.codigo === "pending_operation") return this.consultar(rota, ref);
      return { status: "erro", mensagem: mensagemFocus(j) ?? String(j.codigo ?? "Erro de validação"), bruto: j };
    }
    return this.resposta(j, rota);
  }

  async consultar(rota: Rota, ref: string): Promise<RespostaDocumento> {
    const r = await this.req("GET", `/v2/${rota}/${encodeURIComponent(ref)}`);
    const j = await this.json(r);
    if (r.status === 404) return { status: "erro" as const, mensagem: "Documento não encontrado no provedor.", bruto: j };
    if (r.status >= 400) throw new ErroProvedor(mensagemFocus(j) ?? `Erro ${r.status} ao consultar.`, r.status, j);
    return this.resposta(j, rota);
  }

  async cancelar(rota: Rota, ref: string, justificativa: string): Promise<RespostaDocumento> {
    const r = await this.req("DELETE", `/v2/${rota}/${encodeURIComponent(ref)}`, { justificativa });
    const j = await this.json(r);
    if (r.status >= 400) throw new ErroProvedor(mensagemFocus(j) ?? `Erro ${r.status} ao cancelar.`, r.status, j);
    if (j.status !== "cancelado") throw new ErroProvedor(mensagemFocus(j) ?? "O cancelamento não foi aceito.", r.status, j);
    return { ...this.resposta(j, rota), status: "cancelado" as const };
  }

  async listarRecebidas(cnpj: string, versao: number) {
    const r = await this.req("GET", `/v2/nfes_recebidas?cnpj=${cnpj}&versao=${versao}`);
    if (r.status === 401) throw new ErroProvedor("Token da Focus NFe recusado.", 401);
    if (r.status >= 400) {
      const j = await this.json(r);
      throw new ErroProvedor(mensagemFocus(j) ?? `Erro ${r.status} ao buscar notas recebidas.`, r.status, j);
    }
    const lista = (await r.json()) as Record<string, unknown>[];
    const max = Number(r.headers.get("X-Max-Version") ?? versao);
    return {
      versao: Number.isFinite(max) ? Math.max(max, versao) : versao,
      total: Number(r.headers.get("X-Total-Count") ?? lista.length),
      notas: lista.map((n) => ({
        chave: String(n.chave_nfe ?? ""),
        emitente_cnpj: (n.documento_emitente as string) ?? null,
        emitente_nome: (n.nome_emitente as string) ?? null,
        emissao: (n.data_emissao as string) ?? null,
        valor_total: Number(n.valor_total ?? 0),
        situacao: (n.situacao as string) ?? null,
        manifestacao: (n.manifestacao_destinatario as string) ?? null,
        completa: n.nfe_completa === true || n.nfe_completa === "true",
      })),
    };
  }

  async manifestarCiencia(chave: string) {
    const r = await this.req("POST", `/v2/nfes_recebidas/${chave}/manifesto`, { tipo: "ciencia" });
    if (r.status >= 400) {
      const j = await this.json(r);
      throw new ErroProvedor(mensagemFocus(j) ?? `Erro ${r.status} ao registrar a ciência da nota.`, r.status, j);
    }
  }

  async baixarXmlRecebida(chave: string) {
    const r = await this.req("GET", `/v2/nfes_recebidas/${chave}.xml`, undefined, "application/xml");
    if (r.status === 404) throw new ErroProvedor("O XML ainda não está disponível. Aguarde alguns minutos após a ciência e tente de novo.", 404);
    if (r.status >= 400) throw new ErroProvedor(`Erro ${r.status} ao baixar o XML.`, r.status);
    return r.text();
  }
}

// ---------------------------------------------------------------------------------------------
// Simulação: para treinamento e testes. Nada é enviado à SEFAZ/prefeitura; documentos SEM valor fiscal.
// ---------------------------------------------------------------------------------------------
class Simulacao implements ProvedorFiscal {
  nome = "Simulação";
  ambiente = "simulacao" as const;
  private static docs = new Map<string, RespostaDocumento>();

  async emitir(rota: Rota, ref: string, payload: unknown): Promise<RespostaDocumento> {
    const p = payload as { items?: unknown[]; servico?: { valor_servicos?: number }; valor_servico?: number };
    const servico = rota === "nfse" || rota === "nfsen";
    if (!servico && !p.items?.length) return { status: "erro" as const, mensagem: "Simulação: nota sem itens." };
    if (servico && !(Number(p.servico?.valor_servicos ?? p.valor_servico) > 0)) return { status: "erro" as const, mensagem: "Simulação: valor do serviço zerado." };
    const numero = String(Math.floor(Date.now() / 1000) % 1_000_000);
    const d: RespostaDocumento = {
      status: "autorizado",
      numero,
      serie: servico ? null : "999",
      chave: servico ? null : `00000000000000000000${numero.padStart(24, "0")}`.slice(-44),
      protocolo: "SIMULACAO",
      codigo_verificacao: servico ? "SIMULA" : null,
      mensagem: "Documento simulado — sem valor fiscal.",
      bruto: { simulacao: true, payload },
    };
    Simulacao.docs.set(`${rota}:${ref}`, d);
    return d;
  }
  async consultar(rota: Rota, ref: string): Promise<RespostaDocumento> {
    // Em ambiente serverless a memória não persiste entre requisições: sem registro, considera autorizado.
    return Simulacao.docs.get(`${rota}:${ref}`) ?? { status: "autorizado" as const, mensagem: "Documento simulado — sem valor fiscal." };
  }
  async cancelar(): Promise<RespostaDocumento> {
    return { status: "cancelado" as const, mensagem: "Cancelamento simulado." };
  }
  async listarRecebidas(_cnpj: string, versao: number) {
    return { notas: [], versao, total: 0 };
  }
  async manifestarCiencia() {}
  async baixarXmlRecebida(): Promise<string> {
    throw new ErroProvedor("Na simulação não há notas da SEFAZ para baixar. Importe o arquivo XML.");
  }
}
