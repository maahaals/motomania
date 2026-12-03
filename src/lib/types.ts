export type Papel = "admin" | "gerente" | "balcao" | "mecanico";

export interface Perfil {
  id: string;
  nome: string;
  email: string | null;
  papel: Papel;
  ativo: boolean;
}

export interface Produto {
  id: number;
  descricao: string;
  codigo_barras: string;
  numero_fabricante: string | null;
  numero_original: string | null;
  grupo_id: number | null;
  grupo: string | null;
  marca_id: number | null;
  marca: string | null;
  aplicacao: string | null;
  localizacao: string | null;
  unidade: string;
  preco_venda: number;
  preco_custo: number;
  custo_medio: number;
  estoque_atual: number;
  estoque_reservado: number;
  estoque_disponivel: number;
  estoque_minimo: number;
  ativo: boolean;
  observacoes: string | null;
  ncm: string | null;
  cest: string | null;
  cfop: string | null;
  origem: number;
  cst_csosn: string | null;
}

export interface Opcao {
  id: number;
  nome: string;
}

export type CriterioBusca =
  | "geral"
  | "descricao_exata"
  | "descricao_parcial"
  | "utilizacao"
  | "numero_original"
  | "numero_fabricante"
  | "codigo_barras";

export const CRITERIOS: { valor: CriterioBusca; rotulo: string }[] = [
  { valor: "geral", rotulo: "Geral (código, nº ou descrição)" },
  { valor: "descricao_exata", rotulo: "Descrição exata" },
  { valor: "descricao_parcial", rotulo: "Descrição parcial" },
  { valor: "utilizacao", rotulo: "Utilização" },
  { valor: "numero_original", rotulo: "Nº Original" },
  { valor: "numero_fabricante", rotulo: "Nº Fabricante" },
  { valor: "codigo_barras", rotulo: "Código de barras" },
];

export const PAPEIS: Record<Papel, string> = {
  admin: "Administrador",
  gerente: "Gerente",
  balcao: "Balcão",
  mecanico: "Mecânico",
};
