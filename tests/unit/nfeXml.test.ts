import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { lerNFe } from "@/lib/nfeXml";

const xml = readFileSync(new URL("../fixtures/nfe-compra.xml", import.meta.url), "utf8");

describe("leitura do XML da NF-e", () => {
  it("lê cabeçalho, emitente, totais e itens", () => {
    const { nota, itens } = lerNFe(xml);
    expect(nota.chave).toBe("52261212345678000199550010000012341000012345");
    expect(nota).toMatchObject({ numero: 1234, serie: 1, natureza_operacao: "VENDA DE MERCADORIA", destinatario_cnpj: "11222333000181" });
    expect(nota.emitente).toMatchObject({ cnpj: "12345678000199", razao_social: "DISTRIBUIDORA MOTO PECAS LTDA", cidade: "GOIANIA", cep: "74000000" });
    expect(nota.totais).toEqual({ produtos: 300, frete: 6, seguro: 0, desconto: 5, outros: 0, ipi: 10, icms_st: 4.5, total: 315.5 });
    expect(itens).toHaveLength(2);
    expect(itens[0]).toMatchObject({ n_item: 1, codigo: "REL-160", ean: "7891000000014", ncm: "87149990", unidade: "KT", quantidade: 2, valor_unitario: 100, valor_total: 200, frete: 6, ipi: 10, icms_st: 4.5, origem: 0 });
    expect(itens[1]).toMatchObject({ codigo: "000123", ean: null, cest: "0101500", desconto: 5, origem: 2 });
  });

  it("recusa arquivos que não são NF-e", () => {
    expect(() => lerNFe("<html></html>")).toThrow(/não é uma NF-e/);
    expect(() => lerNFe("<resNFe><chNFe>1</chNFe></resNFe>")).toThrow(/resumo/);
  });
});
