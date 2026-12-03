import { beforeAll, afterAll, describe, expect, it } from "vitest";
import type { Client } from "pg";
import { connect, criarUsuario, como, resetDb } from "./helpers";

let c: Client;
let admin: string;
let balcao: string;
let mecanico: string;
let corrente: number; // tem o EAN de fábrica 7891000000014
let pastilha: number; // nº fabricante "PF-1020"
let vela: number; // descrição diferente da usada pelo fornecedor

const EAN_CORRENTE = "7891000000014";
const EAN_NOVO = "7891000000021";
const CHAVE1 = "52261212345678000199550010000012341000012345";
const CHAVE2 = "52261212345678000199550010000012351000012346";
const num = (v: unknown) => Number(v);

beforeAll(async () => {
  resetDb();
  c = await connect();
  admin = await criarUsuario(c, "dono");
  balcao = await criarUsuario(c, "atendente", "balcao");
  mecanico = await criarUsuario(c, "mecanico", "mecanico");
  corrente = num((await c.query(`insert into produtos (descricao, codigo_barras, preco_venda, preco_custo, estoque_atual)
    values ('Kit relação CG 160', '${EAN_CORRENTE}', 250, 120, 2) returning id`)).rows[0].id);
  pastilha = num((await c.query(`insert into produtos (descricao, numero_fabricante, preco_venda, preco_custo, estoque_atual)
    values ('Pastilha de freio dianteira', 'PF-1020', 40, 15, 0) returning id`)).rows[0].id);
  vela = num((await c.query(`insert into produtos (descricao, preco_venda, preco_custo, estoque_atual)
    values ('Vela de ignição NGK CPR8EA', 30, 12, 5) returning id`)).rows[0].id);
});
afterAll(async () => c?.end());

const produto = async (id: number) =>
  (await c.query("select estoque_atual::float atual, custo_medio::float custo_medio, preco_custo::float preco_custo, preco_venda::float preco, ncm from produtos where id=$1", [id])).rows[0];

const nota = (chave: string, numero: number) => ({
  chave, numero, serie: 1, emissao: "2026-12-01T10:00:00-03:00", natureza_operacao: "VENDA",
  destinatario_cnpj: "11222333000181",
  emitente: { cnpj: "12.345.678/0001-99", razao_social: "Distribuidora Moto Peças Ltda", cidade: "Goiânia", uf: "GO" },
  totais: { produtos: 0, frete: 10, total: 0 },
  xml: "<nfeProc/>",
});

function registrar(user: string, n: unknown, itens: unknown[]) {
  return como(c, user, () => c.query("select registrar_nota_entrada($1, $2) id", [JSON.stringify(n), JSON.stringify(itens)])).then((r) => num(r.rows[0].id));
}
function importar(user: string, id: number, itens: unknown[]) {
  return como(c, user, () => c.query("select importar_nota_entrada($1, $2) r", [id, JSON.stringify(itens)])).then((r) => r.rows[0].r);
}
const itensDaNota = async (id: number) =>
  (await c.query("select id, n_item, produto_id, acao, sugestao, fator_conversao::float fator, custo_total::float custo_total from nota_entrada_itens where nota_id=$1 order by n_item", [id])).rows;

describe("notas de entrada", () => {
  let n1: number;

  it("valida GTIN", async () => {
    const r = (await c.query(`select f_gtin_valido('${EAN_CORRENTE}') a, f_gtin_valido('7891000000015') b, f_gtin_valido('SEM GTIN') c, f_gtin_valido('00000000') d`)).rows[0];
    expect(r).toEqual({ a: true, b: false, c: false, d: false });
  });

  it("mecânico não registra nota", async () => {
    await expect(registrar(mecanico, nota(CHAVE1, 1234), [{ n_item: 1, codigo: "X", descricao: "X", quantidade: 1 }])).rejects.toThrow(/permiss/i);
  });

  it("registra a nota sem mexer no estoque e sugere vínculos (EAN e nº fabricante)", async () => {
    n1 = await registrar(balcao, nota(CHAVE1, 1234), [
      // mesmo EAN do cadastro, descrição diferente
      { n_item: 1, codigo: "REL-160", ean: EAN_CORRENTE, descricao: "RELACAO TRANSMISSAO HONDA CG160 C/ RETENTOR", ncm: "87149990", unidade: "KT",
        quantidade: 2, valor_unitario: 100, valor_total: 200, frete: 6, ipi: 10 },
      // código do fornecedor = nº do fabricante cadastrado
      { n_item: 2, codigo: "pf 1020", ean: "SEM GTIN", descricao: "PASTILHA FREIO DIANT", ncm: "87149490", unidade: "PC",
        quantidade: 10, valor_unitario: 14, valor_total: 140, desconto: 10, frete: 4 },
      // vela com outra grafia e vendida em caixa com 10
      { n_item: 3, codigo: "NGK-CX10", descricao: "VELA NGK CPR8EA-9 CX C/10", ncm: "85111000", unidade: "CX", quantidade: 1, valor_unitario: 100, valor_total: 100 },
      // inédito
      { n_item: 4, codigo: "RET-77", ean: EAN_NOVO, descricao: "RETROVISOR FAZER 250 LE", ncm: "87149990", unidade: "UN", quantidade: 2, valor_unitario: 35, valor_total: 70 },
      // brinde/uso e consumo
      { n_item: 5, codigo: "CAT", descricao: "CATALOGO PROMOCIONAL", quantidade: 1, valor_unitario: 0, valor_total: 0 },
    ]);
    const its = await itensDaNota(n1);
    expect(its.map((i) => [i.produto_id && num(i.produto_id), i.acao, i.sugestao])).toEqual([
      [corrente, "vincular", "codigo_barras"],
      [pastilha, "vincular", "numero_fabricante"],
      [null, null, null],
      [null, null, null],
      [null, null, null],
    ]);
    expect(its[0].custo_total).toBe(216);
    expect(its[1].custo_total).toBe(134);
    expect((await produto(corrente)).atual).toBe(2);
    const f = (await c.query("select razao_social, cnpj from fornecedores")).rows;
    expect(f).toEqual([{ razao_social: "Distribuidora Moto Peças Ltda", cnpj: "12345678000199" }]);
    const st = (await c.query("select status, fornecedor_id is not null tem from notas_entrada where id=$1", [n1])).rows[0];
    expect(st).toEqual({ status: "pendente", tem: true });
  });

  it("sugere produtos de descrição parecida", async () => {
    const r = (await como(c, balcao, () => c.query("select id from produtos_parecidos('VELA NGK CPR8EA-9 CX C/10', 3)"))).rows;
    expect(num(r[0].id)).toBe(vela);
  });

  it("exige decisão em todos os itens antes de importar", async () => {
    await expect(importar(balcao, n1, [])).rejects.toThrow(/Item 3 .*escolha vincular/);
    expect((await produto(corrente)).atual).toBe(2);
  });

  it("importa: soma ao estoque existente, cadastra só o inédito e memoriza vínculos", async () => {
    const its = await itensDaNota(n1);
    const r = await importar(balcao, n1, [
      { id: its[0].id, acao: "vincular", produto_id: corrente, preco_venda: 260 },
      { id: its[1].id, acao: "vincular" },
      { id: its[2].id, acao: "vincular", produto_id: vela, fator: 10 },
      { id: its[3].id, acao: "novo", novo: { descricao: "Retrovisor Fazer 250 LE", localizacao: "P2B3", preco_venda: 79.9 } },
      { id: its[4].id, acao: "ignorar" },
    ]);
    expect(r.entradas).toBe(4);
    expect(r.novos).toBe(1);
    expect(r.ignorados).toBe(1);

    // corrente: 2 + 2, custo (200+6+10)/2 = 108; custo médio (2*120 + 2*108)/4 = 114; preço atualizado
    expect(await produto(corrente)).toMatchObject({ atual: 4, preco_custo: 108, custo_medio: 114, preco: 260 });
    // pastilha: custo (140-10+4)/10 = 13,4; NCM completado pela nota
    expect(await produto(pastilha)).toMatchObject({ atual: 10, preco_custo: 13.4, ncm: "87149490", preco: 40 });
    // vela: 1 caixa x 10 = 10 unidades a 10,00
    expect(await produto(vela)).toMatchObject({ atual: 15, preco_custo: 10 });

    const novo = (await c.query("select id, descricao, codigo_barras, numero_fabricante, localizacao, estoque_atual::float atual, preco_venda::float preco, unidade from produtos where descricao like 'Retrovisor%'")).rows[0];
    expect(novo).toMatchObject({ codigo_barras: EAN_NOVO, numero_fabricante: "RET-77", localizacao: "P2B3", atual: 2, preco: 79.9, unidade: "UN" });
    expect((await c.query("select count(*)::int n from produtos where descricao ilike '%catalogo%'")).rows[0].n).toBe(0);

    const pf = (await c.query("select codigo_fornecedor, produto_id, fator_conversao::float fator from produto_fornecedor order by codigo_fornecedor")).rows;
    expect(pf.map((x) => [x.codigo_fornecedor, num(x.produto_id), x.fator]).sort((a, b) => String(a[0]).localeCompare(String(b[0])))).toEqual([
      ["NGK-CX10", vela, 10], ["pf 1020", pastilha, 1], ["REL-160", corrente, 1], ["RET-77", num(novo.id), 1],
    ]);
    const mov = (await c.query("select count(*)::int n from movimentos_estoque where tipo='entrada_nota' and origem_tipo='nota_entrada' and origem_id=$1", [n1])).rows[0].n;
    expect(mov).toBe(4);
    expect((await c.query("select status, importada_em is not null ok from notas_entrada where id=$1", [n1])).rows[0]).toEqual({ status: "importada", ok: true });
  });

  it("não importa a mesma nota duas vezes", async () => {
    await expect(registrar(balcao, nota(CHAVE1, 1234), [{ n_item: 1, codigo: "X", descricao: "X", quantidade: 1 }])).rejects.toThrow(/já foi importada/);
    await expect(importar(balcao, n1, [])).rejects.toThrow(/já foi importada/);
  });

  it("na próxima compra do mesmo fornecedor o vínculo (e o fator) já vem pronto", async () => {
    const n2 = await registrar(balcao, nota(CHAVE2, 1235), [
      { n_item: 1, codigo: "NGK-CX10", descricao: "VELA NGK CPR8EA9 (CX 10)", quantidade: 2, valor_unitario: 110, valor_total: 220 },
    ]);
    const its = await itensDaNota(n2);
    expect(its[0]).toMatchObject({ acao: "vincular", sugestao: "fornecedor", fator: 10 });
    expect(num(its[0].produto_id)).toBe(vela);
    await importar(balcao, n2, []);
    expect((await produto(vela)).atual).toBe(35);
  });

  it("estorno: só gerente/admin; devolve o estoque e a nota volta para conferência", async () => {
    await expect(como(c, balcao, () => c.query("select estornar_nota_entrada($1, 'erro')", [n1]))).rejects.toThrow(/permiss/i);
    await como(c, admin, () => c.query("select estornar_nota_entrada($1, 'Vinculei errado')", [n1]));
    expect((await produto(corrente)).atual).toBe(2);
    expect((await produto(vela)).atual).toBe(25);
    expect((await c.query("select status from notas_entrada where id=$1", [n1])).rows[0].status).toBe("pendente");
  });

  it("resumos da busca automática: entram como 'resumo' sem duplicar", async () => {
    const resumos = [
      { chave: CHAVE1, emitente_cnpj: "12345678000199", emitente_nome: "Distribuidora", valor_total: 500, situacao: "autorizada" },
      { chave: "52261299888777000155550010000099991000099999", emitente_cnpj: "99888777000155", emitente_nome: "Outro Fornecedor", valor_total: 80, situacao: "autorizada" },
      { chave: "invalida" },
    ];
    const r1 = (await como(c, balcao, () => c.query("select registrar_resumos_nfe($1) n", [JSON.stringify(resumos)]))).rows[0].n;
    const r2 = (await como(c, balcao, () => c.query("select registrar_resumos_nfe($1) n", [JSON.stringify(resumos)]))).rows[0].n;
    expect([r1, r2]).toEqual([1, 0]);
    const nova = (await c.query("select status, origem, numero::int, serie from notas_entrada where emitente_cnpj='99888777000155'")).rows[0];
    expect(nova).toEqual({ status: "resumo", origem: "sefaz", numero: 9999, serie: 1 });
    // resumo não pode ser importado antes de baixar o XML
    const id = (await c.query("select id from notas_entrada where emitente_cnpj='99888777000155'")).rows[0].id;
    await expect(importar(balcao, num(id), [])).rejects.toThrow(/Baixe o XML/);
    // a nota já existente não volta a ser resumo
    expect((await c.query("select status from notas_entrada where id=$1", [n1])).rows[0].status).toBe("pendente");
  });

  it("ignorar e voltar", async () => {
    const id = num((await c.query("select id from notas_entrada where emitente_cnpj='99888777000155'")).rows[0].id);
    await como(c, balcao, () => c.query("select ignorar_nota_entrada($1, true)", [id]));
    expect((await c.query("select status from notas_entrada where id=$1", [id])).rows[0].status).toBe("ignorada");
    await como(c, balcao, () => c.query("select ignorar_nota_entrada($1, false)", [id]));
    expect((await c.query("select status from notas_entrada where id=$1", [id])).rows[0].status).toBe("resumo");
  });

  it("anon não lê notas nem executa funções", async () => {
    await c.query("begin");
    await c.query("set local role anon");
    await expect(c.query("select * from notas_entrada")).rejects.toThrow(/permission denied/);
    await c.query("rollback");
    await c.query("begin");
    await c.query("set local role anon");
    await expect(c.query("select importar_nota_entrada(1, '[]')")).rejects.toThrow(/permission denied/);
    await c.query("rollback");
  });
});
