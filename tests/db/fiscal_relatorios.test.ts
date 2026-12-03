import { beforeAll, afterAll, describe, expect, it } from "vitest";
import type { Client } from "pg";
import { connect, criarUsuario, como, resetDb } from "./helpers";

let c: Client;
let admin: string;
let gerente: string;
let balcao: string;
let mecanico: string;
let cliente: number;
let peca: number;
let tec: number;
let direta: number;
let vendaCli: number;
let osId: number;
let osAberta: number;
let hoje: string;

const num = (v: unknown) => Number(v);

const rpc = (user: string, sql: string, args: unknown[] = []) => como(c, user, () => c.query(sql, args)).then((r) => r.rows);

beforeAll(async () => {
  resetDb();
  c = await connect();
  admin = await criarUsuario(c, "dono");
  gerente = await criarUsuario(c, "gerente", "gerente");
  balcao = await criarUsuario(c, "atendente", "balcao");
  mecanico = await criarUsuario(c, "mecanico", "mecanico");
  hoje = (await c.query("select to_char((now() at time zone 'America/Sao_Paulo')::date, 'YYYY-MM-DD') d")).rows[0].d;
  cliente = num((await c.query("insert into clientes (nome, cpf_cnpj, celular) values ('Maria Moto', '52998224725', '62999990000') returning id")).rows[0].id);
  peca = num((await c.query("insert into produtos (descricao, preco_venda, preco_custo, estoque_atual, ncm) values ('Pastilha', 100, 40, 50, '87149490') returning id")).rows[0].id);
  tec = num((await rpc(admin, "insert into tecnicos (nome, comissao_servico_pct, comissao_peca_pct) values ('Zé', 30, 10) returning id"))[0].id);

  const fin = (dados: object, pag: number) => rpc(balcao, "select * from finalizar_venda($1, $2, $3)",
    [JSON.stringify(dados), JSON.stringify([{ produto_id: peca, quantidade: pag / 100 }]), JSON.stringify([{ forma: "pix", valor: pag }])]);
  direta = num((await fin({}, 200))[0].id);
  vendaCli = num((await fin({ cliente_id: cliente }, 100))[0].id);

  const salvar = (dados: object, servicos: object[], pecas: object[]) => rpc(balcao, "select * from salvar_os(null, $1, $2, $3)",
    [JSON.stringify(dados), JSON.stringify(servicos), JSON.stringify(pecas)]);
  osId = num((await salvar({ cliente_id: cliente, status: "em_andamento", deslocamento: 20, veiculo: { modelo: "CG 160" } },
    [{ descricao: "Revisão", cobranca: "servico", quantidade: 1, valor_unitario: 150, tecnico_id: tec }],
    [{ produto_id: peca, quantidade: 1, tecnico_id: tec }]))[0].id);
  await rpc(balcao, "select entregar_os($1, $2)", [osId, JSON.stringify([{ forma: "dinheiro", valor: 270 }])]);
  osAberta = num((await salvar({ cliente_id: cliente, veiculo: { modelo: "Fan 150" } },
    [{ descricao: "Troca de óleo", cobranca: "servico", quantidade: 1, valor_unitario: 30, tecnico_id: tec }], []))[0].id);
});
afterAll(async () => c?.end());

describe("relatórios", () => {
  it("DRE: receitas por origem, CMV, comissões e resultado", async () => {
    await expect(rpc(balcao, "select relatorio_dre($1, $1)", [hoje])).rejects.toThrow(/permiss/i);
    const r = (await rpc(gerente, "select relatorio_dre($1, $1) r", [hoje]))[0].r;
    expect(r.meses).toHaveLength(1);
    expect(Object.fromEntries(Object.entries(r.total).map(([k, v]) => [k, num(v)]))).toEqual({
      qtd_vendas: 2, qtd_os: 1, receita_vendas: 300, receita_pecas_os: 100, receita_mao_obra: 150, receita_outros_os: 20,
      descontos: 0, cmv: 160, comissoes: 55,
    });
  });

  it("DRE com vários meses devolve uma linha por mês", async () => {
    const r = (await rpc(admin, "select relatorio_dre('2026-01-01', '2026-03-31') r"))[0].r;
    expect(r.meses.map((m: { mes: string }) => m.mes)).toEqual(["2026-01", "2026-02", "2026-03"]);
  });

  it("comissões: por serviço e peça do técnico, só O.S. entregues", async () => {
    const rows = await rpc(admin, "select tipo, descricao, base::float, percentual::float, comissao::float from relatorio_comissoes($1, $1) order by tipo", [hoje]);
    expect(rows).toEqual([
      { tipo: "peca", descricao: "Pastilha", base: 100, percentual: 10, comissao: 10 },
      { tipo: "servico", descricao: "Revisão", base: 150, percentual: 30, comissao: 45 },
    ]);
  });
});

describe("fiscal", () => {
  const iniciar = (user: string, tipo: string, rota: string, origem: string, id: number, valor: number, amb = "homologacao") =>
    rpc(user, "select * from iniciar_documento_fiscal($1, $2, $3, $4, $5, $6, 'focusnfe')", [tipo, rota, origem, id, valor, amb]).then((r) => r[0]);

  it("pendências: vendas com nota solicitada (ou todas) e O.S. entregues", async () => {
    const so = await rpc(balcao, "select origem_tipo, origem_id, falta_produtos, falta_servicos from pendencias_fiscais($1, 'homologacao')", [hoje]);
    expect(so).toEqual([{ origem_tipo: "os", origem_id: String(osId), falta_produtos: true, falta_servicos: true }]);
    const todas = await rpc(balcao, "select origem_tipo from pendencias_fiscais($1, 'homologacao', true)", [hoje]);
    expect(todas.map((x) => x.origem_tipo).sort()).toEqual(["os", "venda", "venda"]);
    expect(await rpc(mecanico, "select * from pendencias_fiscais($1, 'homologacao', true)", [hoje])).toEqual([]);
  });

  it("regras de origem", async () => {
    await expect(iniciar(mecanico, "nfce", "nfce", "venda", direta, 200)).rejects.toThrow(/permiss/i);
    await expect(iniciar(balcao, "nfse", "nfsen", "venda", direta, 200)).rejects.toThrow(/não tem serviço/);
    await expect(iniciar(balcao, "nfe", "nfe", "venda", direta, 200)).rejects.toThrow(/exige o cliente/);
    await expect(iniciar(balcao, "nfse", "nfsen", "os", osAberta, 30)).rejects.toThrow(/depois de entregar/);
    await expect(iniciar(balcao, "nfce", "nfce", "venda", direta, 0)).rejects.toThrow(/Não há valor/);
  });

  it("uma nota de produtos por venda; após erro pode emitir de novo", async () => {
    const d1 = await iniciar(balcao, "nfce", "nfce", "venda", direta, 200);
    expect(d1).toMatchObject({ status: "processando", referencia: `mm-nfce-venda-${direta}-1-h`, numero_dps: null });
    await expect(iniciar(balcao, "nfe", "nfe", "venda", vendaCli, 100)).resolves.toBeTruthy();
    await expect(iniciar(balcao, "nfce", "nfce", "venda", direta, 200)).rejects.toThrow(/Já existe nota de produtos/);
    await rpc(balcao, "select atualizar_documento_fiscal($1, $2)", [d1.id, JSON.stringify({ status: "erro", mensagem: "NCM inválido" })]);
    const d2 = await iniciar(balcao, "nfce", "nfce", "venda", direta, 200);
    expect(d2.referencia).toBe(`mm-nfce-venda-${direta}-2-h`);
    // simulação não bloqueia a emissão real
    await expect(iniciar(balcao, "nfce", "nfce", "venda", direta, 200, "simulacao")).resolves.toBeTruthy();
  });

  it("O.S.: nota de peças e NFS-e separadas, com número da DPS", async () => {
    const s = await iniciar(balcao, "nfse", "nfsen", "os", osId, 170);
    expect(num(s.numero_dps)).toBe(1);
    const p = await iniciar(balcao, "nfce", "nfce", "os", osId, 100);
    expect(p.numero_dps).toBeNull();
    await rpc(balcao, "select atualizar_documento_fiscal($1, $2)", [s.id, JSON.stringify({ status: "autorizado", numero: "55", codigo_verificacao: "ABC", url_danfe: "https://x/danfse.pdf" })]);
    const doc = (await c.query("select status, numero, codigo_verificacao, url_danfe from documentos_fiscais where id=$1", [s.id])).rows[0];
    expect(doc).toEqual({ status: "autorizado", numero: "55", codigo_verificacao: "ABC", url_danfe: "https://x/danfse.pdf" });
    const pend = await rpc(balcao, "select origem_tipo from pendencias_fiscais($1, 'homologacao')", [hoje]);
    expect(pend).toEqual([]);
  });

  it("cancelamento exige motivo de 15+ caracteres e libera nova emissão", async () => {
    const id = (await c.query("select id from documentos_fiscais where origem_tipo='os' and tipo='nfse'")).rows[0].id;
    await expect(rpc(balcao, "select atualizar_documento_fiscal($1, $2)", [id, JSON.stringify({ status: "cancelado", motivo_cancelamento: "erro" })])).rejects.toThrow(/15 caracteres/);
    await rpc(balcao, "select atualizar_documento_fiscal($1, $2)", [id, JSON.stringify({ status: "cancelado", motivo_cancelamento: "Valor do serviço lançado errado" })]);
    await expect(rpc(balcao, "select atualizar_documento_fiscal($1, $2)", [id, JSON.stringify({ status: "autorizado" })])).rejects.toThrow(/já cancelado/);
    const pend = await rpc(balcao, "select falta_produtos, falta_servicos from pendencias_fiscais($1, 'homologacao')", [hoje]);
    expect(pend).toEqual([{ falta_produtos: false, falta_servicos: true }]);
  });

  it("anon não acessa documentos fiscais", async () => {
    await c.query("begin");
    await c.query("set local role anon");
    await expect(c.query("select * from documentos_fiscais")).rejects.toThrow(/permission denied/);
    await c.query("rollback");
  });
});
