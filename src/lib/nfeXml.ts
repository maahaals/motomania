import { XMLParser } from "fast-xml-parser";

/** Dados de uma NF-e de compra, no formato de registrar_nota_entrada. */
export interface NotaLida {
  nota: {
    chave: string;
    numero: number | null;
    serie: number | null;
    emissao: string | null;
    natureza_operacao: string | null;
    destinatario_cnpj: string | null;
    origem: "xml" | "sefaz";
    emitente: {
      cnpj: string | null;
      razao_social: string;
      nome_fantasia: string | null;
      inscricao_estadual: string | null;
      endereco: string | null;
      numero: string | null;
      bairro: string | null;
      cidade: string | null;
      uf: string | null;
      cep: string | null;
      telefone: string | null;
    };
    totais: { produtos: number; frete: number; seguro: number; desconto: number; outros: number; ipi: number; icms_st: number; total: number };
    xml: string;
  };
  itens: {
    n_item: number;
    codigo: string;
    ean: string | null;
    descricao: string;
    ncm: string | null;
    cest: string | null;
    cfop: string | null;
    unidade: string | null;
    quantidade: number;
    valor_unitario: number;
    valor_total: number;
    desconto: number;
    frete: number;
    seguro: number;
    outros: number;
    ipi: number;
    icms_st: number;
    origem: number | null;
  }[];
}

type No = Record<string, unknown>;

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@",
  removeNSPrefix: true,
  parseTagValue: false, // mantém zeros à esquerda (EAN, NCM, CNPJ)
  trimValues: true,
  isArray: (nome) => nome === "det",
});

const txt = (v: unknown): string | null => {
  if (v == null) return null;
  if (typeof v === "object") return txt((v as No)["#text"]);
  const s = String(v).trim();
  return s === "" ? null : s;
};
const n = (v: unknown) => {
  const s = txt(v);
  const x = s == null ? 0 : Number(s);
  return Number.isFinite(x) ? x : 0;
};
const obj = (v: unknown): No => (v && typeof v === "object" ? (v as No) : {});

/** Primeiro grupo filho (ex.: ICMS00, ICMS10, ICMSSN500...) */
const primeiroFilho = (v: unknown): No => {
  const o = obj(v);
  const k = Object.keys(o).find((x) => !x.startsWith("@") && x !== "#text");
  return k ? obj(o[k]) : {};
};

export class ErroXml extends Error {}

/** Lê o XML de uma NF-e (nfeProc ou NFe) e devolve os dados para conferência. */
export function lerNFe(xml: string, origem: "xml" | "sefaz" = "xml"): NotaLida {
  let raiz: No;
  try {
    raiz = parser.parse(xml) as No;
  } catch {
    throw new ErroXml("Arquivo XML inválido ou corrompido.");
  }
  const proc = obj(raiz.nfeProc);
  const nfe = obj(proc.NFe ?? raiz.NFe);
  const inf = obj(nfe.infNFe);
  if (!Object.keys(inf).length) {
    if (raiz.resNFe) throw new ErroXml("Este arquivo é só o resumo da nota. Baixe o XML completo.");
    throw new ErroXml("O arquivo não é uma NF-e (não encontrei o grupo infNFe).");
  }
  const id = txt(inf["@Id"]) ?? "";
  const chave = (id.replace(/\D/g, "") || txt(obj(obj(proc.protNFe).infProt).chNFe) || "").slice(-44);
  if (chave.length !== 44) throw new ErroXml("Chave de acesso não encontrada no XML.");

  const ide = obj(inf.ide);
  if (txt(ide.mod) && txt(ide.mod) !== "55") throw new ErroXml(`Modelo ${txt(ide.mod)} não é NF-e de compra (modelo 55).`);
  const emit = obj(inf.emit);
  const end = obj(emit.enderEmit);
  const dest = obj(inf.dest);
  const tot = obj(obj(inf.total).ICMSTot);

  const dets = (Array.isArray(inf.det) ? inf.det : [inf.det]).filter(Boolean) as No[];
  const itens = dets.map((d, i) => {
    const prod = obj(d.prod);
    const imp = obj(d.imposto);
    const icms = primeiroFilho(imp.ICMS);
    const ipi = obj(obj(imp.IPI).IPITrib);
    const ean = txt(prod.cEAN);
    return {
      n_item: Number(txt(d["@nItem"]) ?? i + 1),
      codigo: txt(prod.cProd) ?? String(i + 1),
      ean: ean && /^\d+$/.test(ean) ? ean : null,
      descricao: txt(prod.xProd) ?? `Item ${i + 1}`,
      ncm: txt(prod.NCM),
      cest: txt(prod.CEST),
      cfop: txt(prod.CFOP),
      unidade: txt(prod.uCom),
      quantidade: n(prod.qCom),
      valor_unitario: n(prod.vUnCom),
      valor_total: n(prod.vProd),
      desconto: n(prod.vDesc),
      frete: n(prod.vFrete),
      seguro: n(prod.vSeg),
      outros: n(prod.vOutro),
      ipi: n(ipi.vIPI),
      icms_st: n(icms.vICMSST),
      origem: txt(icms.orig) != null ? Number(txt(icms.orig)) : null,
    };
  });
  if (!itens.length) throw new ErroXml("A nota não tem itens.");

  return {
    nota: {
      chave,
      numero: txt(ide.nNF) ? Number(txt(ide.nNF)) : null,
      serie: txt(ide.serie) ? Number(txt(ide.serie)) : null,
      emissao: txt(ide.dhEmi) ?? (txt(ide.dEmi) ? `${txt(ide.dEmi)}T12:00:00-03:00` : null),
      natureza_operacao: txt(ide.natOp),
      destinatario_cnpj: txt(dest.CNPJ) ?? txt(dest.CPF),
      origem,
      emitente: {
        cnpj: txt(emit.CNPJ) ?? txt(emit.CPF),
        razao_social: txt(emit.xNome) ?? "",
        nome_fantasia: txt(emit.xFant),
        inscricao_estadual: txt(emit.IE),
        endereco: txt(end.xLgr),
        numero: txt(end.nro),
        bairro: txt(end.xBairro),
        cidade: txt(end.xMun),
        uf: txt(end.UF),
        cep: txt(end.CEP),
        telefone: txt(end.fone),
      },
      totais: {
        produtos: n(tot.vProd),
        frete: n(tot.vFrete),
        seguro: n(tot.vSeg),
        desconto: n(tot.vDesc),
        outros: n(tot.vOutro),
        ipi: n(tot.vIPI),
        icms_st: n(tot.vST),
        total: n(tot.vNF),
      },
      xml,
    },
    itens,
  };
}
