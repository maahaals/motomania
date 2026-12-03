/**
 * Modelos de etiqueta. Medidas em milímetros.
 * - "a4": folha A4 de etiquetas adesivas (impressora comum)
 * - "termica": uma etiqueta por página (etiquetadora térmica via driver),
 *              ou envio em ZPL (Zebra/Elgin/Argox compatível)
 */
export interface ModeloEtiqueta {
  id: string;
  nome: string;
  modo: "a4" | "termica";
  largura: number;
  altura: number;
  colunas: number;
  linhas: number;
  margemSuperior: number;
  margemEsquerda: number;
  espacoHorizontal: number; // entre colunas
  espacoVertical: number; // entre linhas
}

export const MODELOS: ModeloEtiqueta[] = [
  { id: "A4356", nome: "Pimaco A4356 · 63,5 × 25,4 mm · 33 por folha", modo: "a4", largura: 63.5, altura: 25.4, colunas: 3, linhas: 11, margemSuperior: 8.8, margemEsquerda: 7.2, espacoHorizontal: 2.5, espacoVertical: 0 },
  { id: "A4360", nome: "Pimaco A4360 · 63,5 × 38,1 mm · 21 por folha", modo: "a4", largura: 63.5, altura: 38.1, colunas: 3, linhas: 7, margemSuperior: 15.15, margemEsquerda: 7.2, espacoHorizontal: 2.5, espacoVertical: 0 },
  { id: "A4351", nome: "Pimaco A4351 · 38,2 × 21,2 mm · 65 por folha", modo: "a4", largura: 38.2, altura: 21.2, colunas: 5, linhas: 13, margemSuperior: 10.7, margemEsquerda: 4.5, espacoHorizontal: 2.5, espacoVertical: 0 },
  { id: "T50x30", nome: "Térmica 50 × 30 mm (1 coluna)", modo: "termica", largura: 50, altura: 30, colunas: 1, linhas: 1, margemSuperior: 0, margemEsquerda: 0, espacoHorizontal: 0, espacoVertical: 0 },
  { id: "T60x40", nome: "Térmica 60 × 40 mm (1 coluna)", modo: "termica", largura: 60, altura: 40, colunas: 1, linhas: 1, margemSuperior: 0, margemEsquerda: 0, espacoHorizontal: 0, espacoVertical: 0 },
  { id: "T40x25", nome: "Térmica 40 × 25 mm (1 coluna)", modo: "termica", largura: 40, altura: 25, colunas: 1, linhas: 1, margemSuperior: 0, margemEsquerda: 0, espacoHorizontal: 0, espacoVertical: 0 },
];

export interface ConfigEtiqueta {
  modelo: string;
  /** Ajuste fino de alinhamento da impressora (mm) */
  deslocX?: number;
  deslocY?: number;
}

export interface DadosEtiqueta {
  descricao: string;
  localizacao: string | null;
  numero_fabricante: string | null;
  codigo_barras: string;
}

export function modeloPorId(id?: string | null) {
  return MODELOS.find((m) => m.id === id) ?? MODELOS[0];
}

/** EAN-13 válido? (usa o formato EAN para códigos de fábrica; o resto vai em Code128) */
export function eanValido(c: string) {
  if (!/^\d{13}$/.test(c)) return false;
  const d = c.split("").map(Number);
  const soma = d.slice(0, 12).reduce((s, n, i) => s + n * (i % 2 ? 3 : 1), 0);
  return (10 - (soma % 10)) % 10 === d[12];
}

export function formatoCodigo(c: string): "EAN13" | "CODE128" {
  return eanValido(c) ? "EAN13" : "CODE128";
}

/** Linha do meio: "LOCALIZAÇÃO | Nº FABRICANTE" */
export function linhaMeio(e: Pick<DadosEtiqueta, "localizacao" | "numero_fabricante">) {
  const loc = (e.localizacao ?? "").trim();
  const fab = (e.numero_fabricante ?? "").trim();
  if (loc && fab) return `${loc} | ${fab}`;
  if (fab) return `| ${fab}`;
  return loc;
}

/** Expande a fila em uma lista de etiquetas, com posições em branco no início (folha já usada). */
export function montarEtiquetas<T>(itens: { dado: T; qtd: number }[], pular = 0): (T | null)[] {
  const out: (T | null)[] = Array.from({ length: Math.max(0, pular) }, () => null);
  for (const i of itens) for (let k = 0; k < i.qtd; k++) out.push(i.dado);
  return out;
}

export function paginar<T>(lista: T[], porPagina: number): T[][] {
  const pags: T[][] = [];
  for (let i = 0; i < lista.length; i += porPagina) pags.push(lista.slice(i, i + porPagina));
  return pags;
}

// ---------------------------------------------------------------------------
// ZPL (etiquetadoras térmicas Zebra / Elgin / Argox em emulação ZPL), 203 dpi
// ---------------------------------------------------------------------------
const DOTS = 8; // 203 dpi ≈ 8 pontos por mm

function zplTexto(t: string) {
  // remove caracteres de controle do ZPL e acentos (fonte 0 padrão)
  return t
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[\^~]/g, " ");
}

function quebrar(t: string, max: number, linhas: number) {
  const palavras = t.split(/\s+/);
  const out: string[] = [];
  let atual = "";
  for (const p of palavras) {
    if ((atual + " " + p).trim().length > max) {
      out.push(atual.trim());
      atual = p;
      if (out.length === linhas) break;
    } else atual += " " + p;
  }
  if (out.length < linhas && atual.trim()) out.push(atual.trim());
  return out.slice(0, linhas);
}

export function gerarZPL(etiquetas: DadosEtiqueta[], modelo: ModeloEtiqueta): string {
  const w = Math.round(modelo.largura * DOTS);
  const h = Math.round(modelo.altura * DOTS);
  const m = 2 * DOTS;
  const fonte = Math.max(16, Math.round(h * 0.085));
  const charsLinha = Math.floor((w - 2 * m) / (fonte * 0.55));
  return etiquetas
    .map((e) => {
      const desc = quebrar(zplTexto(e.descricao.toUpperCase()), charsLinha, 2);
      const meio = zplTexto(linhaMeio(e));
      const yMeio = m + fonte * 2 + 6;
      const yBarra = yMeio + fonte + 6;
      const altBarra = Math.max(30, h - yBarra - fonte - m - 4);
      const ean = formatoCodigo(e.codigo_barras) === "EAN13";
      const barra = ean ? `^BEN,${altBarra},N,N^FD${e.codigo_barras.slice(0, 12)}^FS` : `^BCN,${altBarra},N,N,N^FD${e.codigo_barras}^FS`;
      return [
        "^XA",
        "^CI28",
        `^PW${w}`,
        `^LL${h}`,
        `^FO${m},${m}^A0N,${fonte},${fonte}^FB${w - 2 * m},2,0,L^FD${desc.join("\\&")}^FS`,
        `^FO${m},${yMeio}^A0N,${fonte},${fonte}^FB${w - 2 * m},1,0,L^FD${meio}^FS`,
        `^BY2,2,${altBarra}`,
        `^FO${m},${yBarra}${barra}`,
        `^FO0,${yBarra + altBarra + 4}^A0N,${fonte},${fonte}^FB${w},1,0,C^FD${e.codigo_barras}^FS`,
        "^XZ",
      ].join("\n");
    })
    .join("\n");
}
