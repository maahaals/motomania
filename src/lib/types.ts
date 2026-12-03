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

export interface Cliente {
  id: number;
  tipo_pessoa: "F" | "J";
  nome: string;
  nome_fantasia: string | null;
  cpf_cnpj: string | null;
  rg_ie: string | null;
  email: string | null;
  telefone: string | null;
  celular: string | null;
  cep: string | null;
  endereco: string | null;
  numero: string | null;
  complemento: string | null;
  bairro: string | null;
  cidade: string | null;
  uf: string | null;
  codigo_municipio_ibge: string | null;
  data_nascimento: string | null;
  observacoes: string | null;
  ativo: boolean;
}

export type TipoVenda = "venda" | "direta" | "orcamento";
export type StatusVenda = "aberto" | "enviado" | "aprovado" | "recusado" | "convertido" | "finalizada" | "cancelada";
export type FormaPagamento = "dinheiro" | "pix" | "debito" | "credito" | "boleto" | "outro";

export interface Venda {
  id: number;
  tipo: TipoVenda;
  numero: number;
  status: StatusVenda;
  cliente_id: number | null;
  cliente_nome: string | null;
  cliente_telefone: string | null;
  vendedor_id: string | null;
  subtotal: number;
  desconto_itens: number;
  desconto: number;
  total: number;
  observacoes: string | null;
  validade: string | null;
  orcamento_id: number | null;
  venda_id: number | null;
  token_publico: string;
  nota_solicitada: boolean;
  finalizada_em: string | null;
  cancelada_em: string | null;
  motivo_cancelamento: string | null;
  created_at: string;
}

export interface VendaItem {
  id: number;
  venda_id: number;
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
}

export interface Pagamento {
  forma: FormaPagamento;
  valor: number;
  parcelas: number;
}
