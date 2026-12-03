import { describe, expect, it } from "vitest";
import {
  gtinValido, isoBrasilia, montarNotaProdutos, montarNotaServicos, pagamentosDaNota, ratear, valoresOrigem,
  CONFIG_FISCAL_PADRAO, type LojaFiscal, type OrigemFiscal,
} from "@/lib/fiscal/payloads";

const loja: LojaFiscal = {
  razao_social: "Motomania LTDA", cnpj: "12.345.678/0001-95", inscricao_estadual: "123", inscricao_municipal: "9876",
  uf: "GO", cidade: "Goiânia", codigo_municipio_ibge: "5208707", fiscal: null,
};

const os: OrigemFiscal = {
  tipo: "os", id: 7, numero: 15,
  cliente: { nome: "Maria Moto", cpf_cnpj: "529.982.247-25", celular: "(62) 99999-0000", endereco: "Rua 1", numero: "10",
    bairro: "Centro", cidade: "Goiânia", uf: "GO", cep: "74000-000", codigo_municipio_ibge: "5208707" },
  itens: [
    { produto_id: 1, descricao: "Pastilha", codigo_barras: "7891000000014", quantidade: 2, preco_unitario: 50, desconto: 10, ncm: "8714.94.90" },
    { produto_id: 2, descricao: "Óleo", codigo_barras: "123", quantidade: 1, preco_unitario: 110, desconto: 0, ncm: "27101932", cest: "0600500" },
  ],
  servicos: [{ descricao: "Revisão", quantidade: 1, valor_unitario: 150, desconto: 0 }],
  extras: { deslocamento: 50, guincho: 0, outros: 0 },
  desconto_geral: 40,
  pagamentos: [{ forma: "pix", valor: 100 }, { forma: "dinheiro", valor: 260 }],
  veiculo: "CG 160 - ABC1D23",
};

describe("rateios", () => {
  it("ratear fecha o total", () => {
    expect(ratear(10, [1, 1, 1])).toEqual([3.33, 3.33, 3.34]);
    expect(ratear(0, [1, 2])).toEqual([0, 0]);
    expect(ratear(5, [0, 0])).toEqual([0, 0]);
  });

  it("desconto geral da O.S. dividido entre produtos e serviços (com extras)", () => {
    const v = valoresOrigem(os, CONFIG_FISCAL_PADRAO);
    // produtos líquidos 200, serviços 150 + 50 de deslocamento = 200 → 20/20
    expect(v).toMatchObject({ liqProdutos: 200, descProdutos: 20, descServicos: 20, produtos: 180, servicos: 180 });
    const sem = valoresOrigem(os, { ...CONFIG_FISCAL_PADRAO, nfse_incluir_extras: false });
    // base 400: produtos 200 (20), serviços 150 (15), extras fora das notas (5)
    expect(sem).toMatchObject({ produtos: 180, servicos: 135 });
  });

  it("pagamentos rateados para fechar com o valor da nota", () => {
    expect(pagamentosDaNota(os.pagamentos, 180)).toEqual([
      { forma_pagamento: "17", valor_pagamento: 50 },
      { forma_pagamento: "01", valor_pagamento: 130 },
    ]);
    expect(pagamentosDaNota([], 10)).toEqual([{ forma_pagamento: "90", valor_pagamento: 10 }]);
  });

  it("GTIN e data", () => {
    expect(gtinValido("7891000000014")).toBe(true);
    expect(gtinValido("7891000000015")).toBe(false);
    expect(gtinValido("123")).toBe(false);
    expect(isoBrasilia(new Date("2026-12-03T13:05:09Z"))).toBe("2026-12-03T10:05:09-03:00");
  });
});

describe("nota de produtos", () => {
  it("NFC-e da O.S.: itens com NCM, desconto rateado e CPF do consumidor", () => {
    const r = montarNotaProdutos(os, loja, "nfce", new Date("2026-12-03T13:00:00Z"));
    expect(r.problemas).toEqual([]);
    expect(r.valor).toBe(180);
    const p = r.payload as { items: Record<string, unknown>[]; cpf_destinatario: string; cnpj_emitente: string; local_destino: number };
    expect(p.cnpj_emitente).toBe("12345678000195");
    expect(p.cpf_destinatario).toBe("52998224725");
    expect(p.local_destino).toBe(1);
    expect(p.items[0]).toMatchObject({ codigo_ncm: "87149490", cfop: "5102", valor_bruto: 100, valor_desconto: 19, codigo_barras_comercial: "7891000000014", icms_situacao_tributaria: "102" });
    expect(p.items[1]).toMatchObject({ valor_bruto: 110, valor_desconto: 11, codigo_barras_comercial: "SEM GTIN", cest: "0600500" });
    const total = p.items.reduce((a, i) => a + Number(i.valor_bruto) - Number(i.valor_desconto ?? 0), 0);
    expect(total).toBe(180);
  });

  it("NF-e exige cliente completo e NCM; interestadual troca o CFOP", () => {
    const semNcm = { ...os, cliente: { ...os.cliente!, cep: "", uf: "SP" }, itens: [{ ...os.itens[0], ncm: null }] };
    const r = montarNotaProdutos(semNcm, loja, "nfe");
    expect(r.problemas.join(" ")).toMatch(/CEP/);
    expect(r.problemas.join(" ")).toMatch(/sem NCM.*Pastilha/);
    const ok = montarNotaProdutos({ ...os, cliente: { ...os.cliente!, uf: "SP" } }, loja, "nfe");
    expect(ok.problemas).toEqual([]);
    expect(ok.payload).toMatchObject({ local_destino: 2, uf_destinatario: "SP", indicador_inscricao_estadual_destinatario: 9, cep_destinatario: "74000000" });
    expect((ok.payload.items as { cfop: string }[])[0].cfop).toBe("6102");
    expect(montarNotaProdutos({ ...os, cliente: null }, loja, "nfe").problemas[0]).toMatch(/exige o cliente/);
  });
});

describe("nota de serviços", () => {
  it("NFS-e nacional: só mão de obra + extras, com tomador", () => {
    const r = montarNotaServicos(os, loja, 12, new Date("2026-12-03T13:00:00Z"));
    expect(r.rota).toBe("nfsen");
    expect(r.problemas).toEqual([]);
    expect(r.payload).toMatchObject({
      numero_dps: "12", serie_dps: "1", valor_servico: 180, cpf_tomador: "52998224725", codigo_municipio_emissora: "5208707",
      codigo_tributacao_nacional_iss: "140101", codigo_opcao_simples_nacional: 3, data_competencia: "2026-12-03", cep_tomador: "74000000",
    });
    expect(String(r.payload.descricao_servico)).toMatch(/Revisão[\s\S]*Deslocamento[\s\S]*Desconto[\s\S]*O\.S\. nº 15 - Veículo: CG 160/);
  });

  it("NFS-e municipal exige inscrição municipal; venda não tem serviço", () => {
    const mun = { ...loja, inscricao_municipal: null, fiscal: { nfse_layout: "municipal" as const, nfse_aliquota_iss: 2 } };
    const r = montarNotaServicos(os, mun, null);
    expect(r.rota).toBe("nfse");
    expect(r.problemas.join(" ")).toMatch(/inscrição municipal/);
    expect(r.payload).toMatchObject({ servico: { valor_servicos: 180, item_lista_servico: "14.01", aliquota: 2 }, tomador: { cpf: "52998224725" } });
    expect(montarNotaServicos({ ...os, tipo: "venda", servicos: [] }, loja, 1).problemas.join(" ")).toMatch(/não tem serviço/);
  });
});
