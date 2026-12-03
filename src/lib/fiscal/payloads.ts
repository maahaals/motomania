/**
 * Montagem dos documentos fiscais (formato da API v2 da Focus NFe) a partir de uma venda ou O.S.
 * Módulo puro (sem acesso a banco/rede) para poder ser testado.
 *
 * Regras:
 *  - Nota de PRODUTOS (NFC-e modelo 65 ou NF-e modelo 55): peças/produtos.
 *  - Nota de SERVIÇOS (NFS-e): somente mão de obra (e, se configurado, deslocamento/guincho/outros).
 *  - O desconto geral da O.S. é rateado entre produtos e serviços proporcionalmente aos valores.
 *  - As formas de pagamento da nota de produtos são rateadas para fechar com o valor da nota.
 */

export interface ConfigFiscal {
  regime_tributario: number; // 1 Simples, 2 Simples excesso, 3 Normal, 4 MEI
  natureza_operacao: string;
  cfop_dentro_estado: string;
  cfop_fora_estado: string;
  icms_situacao_padrao: string;
  pis_cofins_situacao: string;
  informacoes_complementares: string;
  nfse_layout: "nacional" | "municipal";
  nfse_item_lista_servico: string;
  nfse_codigo_tributacao_nacional: string;
  nfse_codigo_tributario_municipio: string;
  nfse_aliquota_iss: number;
  nfse_codigo_cnae: string;
  nfse_serie_dps: number;
  nfse_incluir_extras: boolean;
}

export const CONFIG_FISCAL_PADRAO: ConfigFiscal = {
  regime_tributario: 1,
  natureza_operacao: "Venda de mercadoria",
  cfop_dentro_estado: "5102",
  cfop_fora_estado: "6102",
  icms_situacao_padrao: "102",
  pis_cofins_situacao: "49",
  informacoes_complementares: "",
  nfse_layout: "nacional",
  nfse_item_lista_servico: "14.01",
  nfse_codigo_tributacao_nacional: "140101",
  nfse_codigo_tributario_municipio: "",
  nfse_aliquota_iss: 0,
  nfse_codigo_cnae: "",
  nfse_serie_dps: 1,
  nfse_incluir_extras: true,
};

export interface LojaFiscal {
  razao_social: string;
  nome_fantasia?: string | null;
  cnpj: string | null;
  inscricao_estadual: string | null;
  inscricao_municipal: string | null;
  uf: string | null;
  cidade: string | null;
  codigo_municipio_ibge: string | null;
  fiscal: Partial<ConfigFiscal> | null;
}

export interface ClienteFiscal {
  nome: string;
  tipo_pessoa?: string | null;
  cpf_cnpj: string | null;
  rg_ie?: string | null;
  email?: string | null;
  telefone?: string | null;
  celular?: string | null;
  cep?: string | null;
  endereco?: string | null;
  numero?: string | null;
  complemento?: string | null;
  bairro?: string | null;
  cidade?: string | null;
  uf?: string | null;
  codigo_municipio_ibge?: string | null;
}

export interface ItemFiscal {
  produto_id: number | null;
  descricao: string;
  codigo_barras?: string | null;
  numero_fabricante?: string | null;
  unidade?: string | null;
  quantidade: number;
  preco_unitario: number;
  desconto: number;
  ncm?: string | null;
  cest?: string | null;
  cfop?: string | null;
  origem?: string | number | null;
  cst_csosn?: string | null;
}

export interface ServicoFiscal {
  descricao: string;
  quantidade: number;
  valor_unitario: number;
  desconto: number;
}

export interface OrigemFiscal {
  tipo: "venda" | "os";
  id: number;
  numero: number | string;
  cliente: ClienteFiscal | null;
  itens: ItemFiscal[];
  servicos: ServicoFiscal[];
  extras: { deslocamento: number; guincho: number; outros: number };
  desconto_geral: number;
  pagamentos: { forma: string; valor: number }[];
  veiculo?: string | null;
}

export interface Resultado {
  payload: Record<string, unknown>;
  valor: number;
  problemas: string[]; // impedem a emissão
  avisos: string[]; // não impedem, mas merecem atenção
}

export const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export const digitos = (s: unknown) => String(s ?? "").replace(/\D/g, "");
const dinheiro = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function configFiscal(loja: Pick<LojaFiscal, "fiscal">): ConfigFiscal {
  return { ...CONFIG_FISCAL_PADRAO, ...(loja.fiscal ?? {}) };
}

/** Distribui `total` proporcionalmente aos `pesos`; o último recebe a diferença de arredondamento. */
export function ratear(total: number, pesos: number[]): number[] {
  const soma = pesos.reduce((a, b) => a + b, 0);
  if (!pesos.length) return [];
  if (soma <= 0 || total === 0) return pesos.map(() => 0);
  let resto = r2(total);
  return pesos.map((p, i) => {
    if (i === pesos.length - 1) return r2(resto);
    const v = r2((total * p) / soma);
    resto = r2(resto - v);
    return v;
  });
}

const brutoItem = (i: { quantidade: number; preco_unitario?: number; valor_unitario?: number }) =>
  r2(i.quantidade * (i.preco_unitario ?? i.valor_unitario ?? 0));

/** Valores de cada nota com o desconto geral rateado. */
export function valoresOrigem(o: OrigemFiscal, cfg: ConfigFiscal) {
  const liqProdutos = r2(o.itens.reduce((a, i) => a + brutoItem(i) - i.desconto, 0));
  const liqServicos = r2(o.servicos.reduce((a, s) => a + brutoItem(s) - s.desconto, 0));
  const extras = r2(o.extras.deslocamento + o.extras.guincho + o.extras.outros);
  const extrasNaNfse = cfg.nfse_incluir_extras ? extras : 0;
  const base = liqProdutos + liqServicos + extras;
  const [descProdutos, descServicos] = base > 0
    ? ratear(o.desconto_geral, [liqProdutos, liqServicos + extrasNaNfse, cfg.nfse_incluir_extras ? 0 : extras])
    : [0, 0];
  return {
    liqProdutos,
    liqServicos,
    extras,
    extrasNaNfse,
    descProdutos: descProdutos ?? 0,
    descServicos: descServicos ?? 0,
    produtos: r2(liqProdutos - (descProdutos ?? 0)),
    servicos: r2(liqServicos + extrasNaNfse - (descServicos ?? 0)),
  };
}

const CODIGO_PAGAMENTO: Record<string, string> = {
  dinheiro: "01",
  credito: "03",
  debito: "04",
  boleto: "15",
  pix: "17",
  outro: "99",
};

/** Pagamentos rateados para somar exatamente `valor` (a O.S. é paga junto, peças + serviços). */
export function pagamentosDaNota(pagamentos: { forma: string; valor: number }[], valor: number) {
  const validos = pagamentos.filter((p) => p.valor > 0);
  if (!validos.length) return [{ forma_pagamento: "90", valor_pagamento: r2(valor) }];
  const partes = ratear(valor, validos.map((p) => p.valor));
  // junta formas iguais
  const por = new Map<string, number>();
  validos.forEach((p, i) => {
    const c = CODIGO_PAGAMENTO[p.forma] ?? "99";
    por.set(c, r2((por.get(c) ?? 0) + partes[i]));
  });
  return [...por].filter(([, v]) => v > 0).map(([forma_pagamento, v]) => ({
    forma_pagamento,
    valor_pagamento: v,
    ...(forma_pagamento === "99" ? { descricao_pagamento: "Outros" } : {}),
  }));
}

export function gtinValido(codigo: unknown): boolean {
  const d = digitos(codigo);
  if (![8, 12, 13, 14].includes(d.length) || String(codigo).trim() !== d) return false;
  const nums = d.split("").map(Number);
  const dv = nums.pop()!;
  const soma = nums.reverse().reduce((a, n, i) => a + n * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (soma % 10)) % 10 === dv;
}

/** Data/hora no fuso de Brasília em ISO 8601 (ex.: 2026-12-03T10:15:00-03:00). */
export function isoBrasilia(d: Date): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
    }).formatToParts(d).map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}-03:00`;
}

function documentoCliente(c: ClienteFiscal | null) {
  const d = digitos(c?.cpf_cnpj);
  if (d.length === 11) return { cpf: d } as const;
  if (d.length === 14) return { cnpj: d } as const;
  return null;
}

function textoOrigem(o: OrigemFiscal) {
  const partes = [o.tipo === "os" ? `O.S. nº ${o.numero}` : `Venda nº ${o.numero}`];
  if (o.veiculo) partes.push(`Veículo: ${o.veiculo}`);
  return partes.join(" - ");
}

const simples = (cfg: ConfigFiscal) => cfg.regime_tributario === 1 || cfg.regime_tributario === 2 || cfg.regime_tributario === 4;

// ---------------------------------------------------------------------------------------------
// Nota de produtos: NFC-e (consumidor no balcão) ou NF-e (com destinatário completo)
// ---------------------------------------------------------------------------------------------
export function montarNotaProdutos(o: OrigemFiscal, loja: LojaFiscal, modelo: "nfe" | "nfce", agora = new Date()): Resultado {
  const cfg = configFiscal(loja);
  const problemas: string[] = [];
  const avisos: string[] = [];
  const v = valoresOrigem(o, cfg);

  if (digitos(loja.cnpj).length !== 14) problemas.push("Cadastre o CNPJ da loja em Configurações.");
  if (!o.itens.length) problemas.push("Não há peças/produtos para esta nota.");
  if (v.produtos <= 0) problemas.push("O valor dos produtos é zero.");

  const doc = documentoCliente(o.cliente);
  const ufLoja = (loja.uf ?? "").toUpperCase();
  const ufCliente = (o.cliente?.uf ?? "").toUpperCase();
  const interestadual = modelo === "nfe" && !!ufCliente && !!ufLoja && ufCliente !== ufLoja;

  if (modelo === "nfe") {
    const c = o.cliente;
    if (!c) problemas.push("A NF-e exige o cliente com CPF/CNPJ e endereço.");
    else {
      if (!doc) problemas.push("Cliente sem CPF/CNPJ válido.");
      const falta = [
        !c.endereco && "endereço", !c.numero && "número", !c.bairro && "bairro", !c.cidade && "cidade",
        !c.uf && "UF", digitos(c.cep).length !== 8 && "CEP",
      ].filter(Boolean);
      if (falta.length) problemas.push(`Complete o cadastro do cliente: ${falta.join(", ")}.`);
      if (!c.codigo_municipio_ibge) avisos.push("Cliente sem código IBGE do município (o provedor tenta localizar pela cidade/UF).");
    }
    if (!ufLoja) problemas.push("Cadastre a UF da loja em Configurações.");
  }

  // desconto: o do item + a parte do desconto geral
  const liquidos = o.itens.map((i) => brutoItem(i) - i.desconto);
  const parteGeral = ratear(v.descProdutos, liquidos);
  const semNcm: string[] = [];

  const items = o.itens.map((i, n) => {
    const ncm = digitos(i.ncm);
    if (ncm.length !== 8) semNcm.push(i.descricao);
    let cfop = digitos(i.cfop) || (interestadual ? cfg.cfop_fora_estado : cfg.cfop_dentro_estado);
    if (cfop.length === 4) cfop = (interestadual ? "6" : "5") + cfop.slice(1);
    const gtin = gtinValido(i.codigo_barras) ? digitos(i.codigo_barras) : "SEM GTIN";
    const un = (i.unidade || "UN").toUpperCase().slice(0, 6);
    const desconto = r2(i.desconto + (parteGeral[n] ?? 0));
    const item: Record<string, unknown> = {
      numero_item: n + 1,
      codigo_produto: String(i.produto_id ?? i.numero_fabricante ?? n + 1),
      descricao: i.descricao.slice(0, 120),
      codigo_ncm: ncm,
      cfop,
      unidade_comercial: un,
      unidade_tributavel: un,
      quantidade_comercial: i.quantidade,
      quantidade_tributavel: i.quantidade,
      valor_unitario_comercial: i.preco_unitario,
      valor_unitario_tributavel: i.preco_unitario,
      valor_bruto: brutoItem(i),
      codigo_barras_comercial: gtin,
      codigo_barras_tributavel: gtin,
      icms_origem: String(i.origem ?? "0") || "0",
      icms_situacao_tributaria: (i.cst_csosn || cfg.icms_situacao_padrao).trim(),
      pis_situacao_tributaria: cfg.pis_cofins_situacao,
      cofins_situacao_tributaria: cfg.pis_cofins_situacao,
    };
    if (desconto > 0) item.valor_desconto = desconto;
    if (digitos(i.cest).length === 7) item.cest = digitos(i.cest);
    return item;
  });
  if (semNcm.length) problemas.push(`Produtos sem NCM (8 dígitos): ${semNcm.slice(0, 5).join(", ")}${semNcm.length > 5 ? "…" : ""}.`);
  if (!simples(cfg)) avisos.push("Regime normal: confira no ambiente de homologação se a CST de ICMS dispensa base/alíquota.");

  const informacoes = [cfg.informacoes_complementares, textoOrigem(o)].filter((x) => x && String(x).trim()).join(" | ");
  const payload: Record<string, unknown> = {
    natureza_operacao: cfg.natureza_operacao,
    data_emissao: isoBrasilia(agora),
    tipo_documento: 1,
    finalidade_emissao: 1,
    presenca_comprador: 1,
    modalidade_frete: 9,
    local_destino: interestadual ? 2 : 1,
    cnpj_emitente: digitos(loja.cnpj),
    regime_tributario_emitente: cfg.regime_tributario,
    items,
    formas_pagamento: pagamentosDaNota(o.pagamentos, v.produtos),
    informacoes_adicionais_contribuinte: informacoes || undefined,
  };

  if (modelo === "nfce") {
    payload.consumidor_final = 1;
    if (doc?.cpf) payload.cpf_destinatario = doc.cpf;
    if (doc?.cnpj) payload.cnpj_destinatario = doc.cnpj;
    if (doc && o.cliente?.nome) payload.nome_destinatario = o.cliente.nome.slice(0, 60);
  } else if (o.cliente) {
    const c = o.cliente;
    const ie = (c.rg_ie ?? "").trim();
    const ieDig = digitos(ie);
    const indicador = doc?.cnpj && ieDig ? 1 : doc?.cnpj && /isent/i.test(ie) ? 2 : 9;
    Object.assign(payload, {
      consumidor_final: indicador === 1 ? 0 : 1,
      ...(doc?.cpf ? { cpf_destinatario: doc.cpf } : {}),
      ...(doc?.cnpj ? { cnpj_destinatario: doc.cnpj } : {}),
      nome_destinatario: c.nome.slice(0, 60),
      indicador_inscricao_estadual_destinatario: indicador,
      ...(indicador === 1 ? { inscricao_estadual_destinatario: ieDig } : {}),
      logradouro_destinatario: c.endereco,
      numero_destinatario: c.numero,
      ...(c.complemento ? { complemento_destinatario: c.complemento } : {}),
      bairro_destinatario: c.bairro,
      municipio_destinatario: c.cidade,
      uf_destinatario: ufCliente,
      cep_destinatario: digitos(c.cep),
      ...(c.codigo_municipio_ibge ? { codigo_municipio_destinatario: digitos(c.codigo_municipio_ibge) } : {}),
      ...(digitos(c.celular || c.telefone) ? { telefone_destinatario: digitos(c.celular || c.telefone) } : {}),
      ...(c.email ? { email_destinatario: c.email } : {}),
    });
  }
  return { payload, valor: v.produtos, problemas, avisos };
}

// ---------------------------------------------------------------------------------------------
// Nota de serviços: NFS-e (padrão nacional ou layout municipal)
// ---------------------------------------------------------------------------------------------
export function discriminacaoServicos(o: OrigemFiscal, cfg: ConfigFiscal): string {
  const v = valoresOrigem(o, cfg);
  const linhas = o.servicos.map((s) => {
    const q = s.quantidade !== 1 ? `${s.quantidade.toLocaleString("pt-BR")} x ${dinheiro(s.valor_unitario)} = ` : "";
    const d = s.desconto > 0 ? ` (desc. ${dinheiro(s.desconto)})` : "";
    return `- ${s.descricao}: ${q}${dinheiro(brutoItem(s))}${d}`;
  });
  if (cfg.nfse_incluir_extras) {
    if (o.extras.deslocamento > 0) linhas.push(`- Deslocamento: ${dinheiro(o.extras.deslocamento)}`);
    if (o.extras.guincho > 0) linhas.push(`- Guincho: ${dinheiro(o.extras.guincho)}`);
    if (o.extras.outros > 0) linhas.push(`- Outros: ${dinheiro(o.extras.outros)}`);
  }
  if (v.descServicos > 0) linhas.push(`Desconto: ${dinheiro(v.descServicos)}`);
  linhas.push(textoOrigem(o));
  return linhas.join("\n").slice(0, 2000);
}

export function montarNotaServicos(o: OrigemFiscal, loja: LojaFiscal, numeroDps: number | null, agora = new Date()): Resultado & { rota: "nfse" | "nfsen" } {
  const cfg = configFiscal(loja);
  const problemas: string[] = [];
  const avisos: string[] = [];
  const v = valoresOrigem(o, cfg);
  const nacional = cfg.nfse_layout !== "municipal";
  const ibge = digitos(loja.codigo_municipio_ibge);
  const im = digitos(loja.inscricao_municipal);

  if (o.tipo !== "os") problemas.push("Venda de balcão não tem serviço.");
  if (digitos(loja.cnpj).length !== 14) problemas.push("Cadastre o CNPJ da loja em Configurações.");
  if (ibge.length !== 7) problemas.push("Cadastre o código IBGE do município da loja em Configurações.");
  if (v.servicos <= 0) problemas.push("Não há valor de serviços (mão de obra) para esta nota.");
  if (nacional && digitos(cfg.nfse_codigo_tributacao_nacional).length !== 6)
    problemas.push("Configure o código de tributação nacional do ISS (6 dígitos) nos dados fiscais.");
  if (!nacional && !cfg.nfse_item_lista_servico) problemas.push("Configure o item da lista de serviços (LC 116) nos dados fiscais.");
  if (!im) (nacional ? avisos : problemas).push("Loja sem inscrição municipal cadastrada.");

  const doc = documentoCliente(o.cliente);
  const c = o.cliente;
  if (!doc) avisos.push("Cliente sem CPF/CNPJ: a nota sai sem identificar o tomador (se a prefeitura permitir).");

  const discriminacao = discriminacaoServicos(o, cfg);
  const data = isoBrasilia(agora);
  const fone = digitos(c?.celular || c?.telefone);
  const optante = simples(cfg);

  let payload: Record<string, unknown>;
  if (nacional) {
    if (numeroDps == null) avisos.push("O número da DPS é definido na emissão.");
    payload = {
      data_emissao: data,
      data_competencia: data.slice(0, 10),
      serie_dps: String(cfg.nfse_serie_dps),
      numero_dps: numeroDps != null ? String(numeroDps) : undefined,
      codigo_municipio_emissora: ibge,
      cnpj_prestador: digitos(loja.cnpj),
      ...(im ? { inscricao_municipal_prestador: im } : {}),
      // 1 não optante, 2 MEI, 3 ME/EPP
      codigo_opcao_simples_nacional: cfg.regime_tributario === 4 ? 2 : optante ? 3 : 1,
      regime_especial_tributacao: 0,
      codigo_municipio_prestacao: ibge,
      codigo_tributacao_nacional_iss: digitos(cfg.nfse_codigo_tributacao_nacional),
      ...(cfg.nfse_codigo_tributario_municipio ? { codigo_tributacao_municipal_iss: cfg.nfse_codigo_tributario_municipio } : {}),
      descricao_servico: discriminacao,
      valor_servico: v.servicos,
      tributacao_iss: 1,
      tipo_retencao_iss: 1,
      ...(cfg.nfse_aliquota_iss > 0 && !optante ? { percentual_aliquota_relativa_municipio: cfg.nfse_aliquota_iss } : {}),
      finalidade_emissao: 0,
      consumidor_final: 1,
      indicador_destinatario: 0,
      ...(doc?.cpf ? { cpf_tomador: doc.cpf } : {}),
      ...(doc?.cnpj ? { cnpj_tomador: doc.cnpj } : {}),
      ...(doc && c
        ? {
            razao_social_tomador: c.nome.slice(0, 150),
            ...(c.email ? { email_tomador: c.email } : {}),
            ...(fone ? { telefone_tomador: fone } : {}),
            ...(c.endereco && c.codigo_municipio_ibge && digitos(c.cep).length === 8
              ? {
                  logradouro_tomador: c.endereco,
                  numero_tomador: c.numero || "S/N",
                  ...(c.complemento ? { complemento_tomador: c.complemento } : {}),
                  bairro_tomador: c.bairro || "",
                  codigo_municipio_tomador: digitos(c.codigo_municipio_ibge),
                  cep_tomador: digitos(c.cep),
                }
              : {}),
          }
        : {}),
    };
  } else {
    payload = {
      data_emissao: data,
      natureza_operacao: "1",
      optante_simples_nacional: optante,
      prestador: { cnpj: digitos(loja.cnpj), inscricao_municipal: im, codigo_municipio: ibge },
      ...(doc && c
        ? {
            tomador: {
              ...(doc.cpf ? { cpf: doc.cpf } : { cnpj: doc.cnpj }),
              razao_social: c.nome.slice(0, 115),
              ...(c.email ? { email: c.email } : {}),
              ...(fone ? { telefone: fone } : {}),
              ...(c.endereco
                ? {
                    endereco: {
                      logradouro: c.endereco,
                      numero: c.numero || "S/N",
                      ...(c.complemento ? { complemento: c.complemento } : {}),
                      bairro: c.bairro || "",
                      ...(c.codigo_municipio_ibge ? { codigo_municipio: digitos(c.codigo_municipio_ibge) } : {}),
                      uf: (c.uf ?? "").toUpperCase(),
                      cep: digitos(c.cep),
                    },
                  }
                : {}),
            },
          }
        : {}),
      servico: {
        valor_servicos: v.servicos,
        iss_retido: false,
        item_lista_servico: cfg.nfse_item_lista_servico,
        discriminacao,
        codigo_municipio: ibge,
        aliquota: cfg.nfse_aliquota_iss,
        ...(cfg.nfse_codigo_tributario_municipio ? { codigo_tributario_municipio: cfg.nfse_codigo_tributario_municipio } : {}),
        ...(cfg.nfse_codigo_cnae ? { codigo_cnae: digitos(cfg.nfse_codigo_cnae) } : {}),
      },
    };
  }
  return { payload, valor: v.servicos, problemas, avisos, rota: nacional ? "nfsen" : "nfse" };
}
