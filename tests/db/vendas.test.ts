import { beforeAll, afterAll, describe, expect, it } from "vitest";
import type { Client } from "pg";
import { connect, criarUsuario, como, resetDb } from "./helpers";

let c: Client;
let admin: string;
let balcao: string;
let mecanico: string;
let p1: number; // R$ 100, estoque 10
let p2: number; // R$ 25,50, estoque 2
let cliente: number;

const num = (v: unknown) => Number(v);

beforeAll(async () => {
  resetDb();
  c = await connect();
  admin = await criarUsuario(c, "dono");
  balcao = await criarUsuario(c, "atendente", "balcao");
  mecanico = await criarUsuario(c, "mec", "mecanico");
  const r = await c.query(
    `insert into produtos (descricao, preco_venda, preco_custo, estoque_atual) values
     ('Kit relação Titan', 100, 60, 10), ('Vela NGK', 25.5, 12, 2) returning id`,
  );
  [p1, p2] = r.rows.map((x) => x.id);
  const cl = await como(c, balcao, () =>
    c.query(`insert into clientes (nome, cpf_cnpj, celular) values ('João da Silva', '123.456.789-09', '(62) 99666-0126') returning id`),
  );
  cliente = cl.rows[0].id;
});
afterAll(async () => c?.end());

const saldo = async (id: number) => num((await c.query("select estoque_atual from produtos where id=$1", [id])).rows[0].estoque_atual);

const finalizar = (user: string, dados: object, itens: object[], pagamentos: object[]) =>
  como(c, user, () =>
    c.query("select * from finalizar_venda($1, $2, $3)", [JSON.stringify(dados), JSON.stringify(itens), JSON.stringify(pagamentos)]),
  ).then((r) => r.rows[0]);

describe("clientes", () => {
  it("normaliza CPF e busca por nome, documento e telefone", async () => {
    const r = await c.query("select cpf_cnpj, tipo_pessoa from clientes where id=$1", [cliente]);
    expect(r.rows[0]).toEqual({ cpf_cnpj: "12345678909", tipo_pessoa: "F" });
    const busca = async (t: string) =>
      (await como(c, mecanico, () => c.query("select nome from pesquisar_clientes($1)", [t]))).rows.map((x) => x.nome);
    expect(await busca("silva joao")).toEqual(["João da Silva"]);
    expect(await busca("12345678")).toEqual(["João da Silva"]);
    expect(await busca("996660126")).toEqual(["João da Silva"]);
  });
  it("não aceita CPF/CNPJ duplicado ou com tamanho errado", async () => {
    await expect(como(c, balcao, () => c.query(`insert into clientes (nome, cpf_cnpj) values ('Outro', '12345678909')`))).rejects.toThrow();
    await expect(como(c, balcao, () => c.query(`insert into clientes (nome, cpf_cnpj) values ('Outro', '123')`))).rejects.toThrow(/inválido/);
  });
});

describe("venda", () => {
  it("venda direta: preço do cadastro, baixa no estoque e pagamento", async () => {
    const antes = await saldo(p1);
    const v = await finalizar(balcao, {}, [{ produto_id: p1, quantidade: 2 }], [{ forma: "pix", valor: 200 }]);
    expect(v.tipo).toBe("direta");
    expect(num(v.total)).toBe(200);
    expect(await saldo(p1)).toBe(antes - 2);
    const m = await c.query("select tipo, origem_id from movimentos_estoque where origem_tipo='venda' and origem_id=$1", [v.id]);
    expect(m.rows).toEqual([{ tipo: "venda", origem_id: v.id }]);
  });

  it("ignora preço enviado pela tela (usa o do cadastro)", async () => {
    const v = await finalizar(balcao, {}, [{ produto_id: p2, quantidade: 1, preco_unitario: 1 }], [{ forma: "dinheiro", valor: 25.5 }]);
    expect(num(v.total)).toBe(25.5);
  });

  it("pagamentos precisam fechar com o total", async () => {
    const antes = await saldo(p1);
    await expect(finalizar(balcao, {}, [{ produto_id: p1, quantidade: 1 }], [{ forma: "pix", valor: 90 }])).rejects.toThrow(/diferentes do total/);
    expect(await saldo(p1)).toBe(antes); // nada foi gravado
  });

  it("limite de desconto do balcão (10%), gerente/admin sem limite", async () => {
    await expect(
      finalizar(balcao, { desconto: 15 }, [{ produto_id: p1, quantidade: 1 }], [{ forma: "pix", valor: 85 }]),
    ).rejects.toThrow(/acima do limite de 10%/);
    const ok = await finalizar(balcao, { desconto: 5 }, [{ produto_id: p1, quantidade: 1, desconto: 5 }], [{ forma: "pix", valor: 90 }]);
    expect(num(ok.total)).toBe(90);
    const adm = await finalizar(admin, { desconto: 30 }, [{ produto_id: p1, quantidade: 1 }], [{ forma: "credito", valor: 70, parcelas: 3 }]);
    expect(num(adm.total)).toBe(70);
  });

  it("venda com cliente pode solicitar nota; mecânico não vende", async () => {
    const v = await finalizar(balcao, { cliente_id: cliente, nota_solicitada: true }, [{ produto_id: p1, quantidade: 1 }], [{ forma: "debito", valor: 100 }]);
    expect(v.tipo).toBe("venda");
    expect(v.nota_solicitada).toBe(true);
    await expect(finalizar(mecanico, {}, [{ produto_id: p1, quantidade: 1 }], [{ forma: "pix", valor: 100 }])).rejects.toThrow(/Permissão/);
  });

  it("bloqueio de estoque considera peças reservadas na oficina", async () => {
    await c.query(`update configuracoes set parametros = parametros || '{"bloquear_estoque_negativo": true}'`);
    await c.query("select _reservar_estoque($1, 1)", [p2]); // p2: saldo 1, reservado 1 => disponível 0
    await expect(finalizar(balcao, {}, [{ produto_id: p2, quantidade: 1 }], [{ forma: "pix", valor: 25.5 }])).rejects.toThrow(/Estoque insuficiente/);
    await c.query("select _reservar_estoque($1, -1)", [p2]);
    await c.query(`update configuracoes set parametros = parametros || '{"bloquear_estoque_negativo": false}'`);
  });

  it("cancelamento estorna o estoque; só gerente/admin", async () => {
    const v = await finalizar(balcao, {}, [{ produto_id: p1, quantidade: 3 }], [{ forma: "pix", valor: 300 }]);
    const depois = await saldo(p1);
    await expect(como(c, balcao, () => c.query("select cancelar_venda($1, 'erro')", [v.id]))).rejects.toThrow(/Permissão/);
    await como(c, admin, () => c.query("select cancelar_venda($1, 'cliente desistiu')", [v.id]));
    expect(await saldo(p1)).toBe(depois + 3);
    await expect(como(c, admin, () => c.query("select cancelar_venda($1, 'de novo')", [v.id]))).rejects.toThrow(/já está cancelada/);
  });

  it("tela não grava direto nas tabelas de venda", async () => {
    await expect(como(c, admin, () => c.query("update vendas set total = 1"))).rejects.toThrow(/permission denied/);
  });
});

describe("orçamento", () => {
  let orc: { id: number; numero: number; token_publico: string };

  it("salva sem mexer no estoque e numera separado das vendas", async () => {
    const antes = await saldo(p1);
    const r = await como(c, balcao, () =>
      c.query("select * from salvar_orcamento(null, $1, $2)", [
        JSON.stringify({ cliente_nome: "Pedro (balcão)", cliente_telefone: "62999990000", desconto: 2 }),
        JSON.stringify([{ produto_id: p1, quantidade: 1 }, { produto_id: p2, quantidade: 2, desconto: 1 }]),
      ]),
    );
    orc = r.rows[0];
    expect(num(orc.numero)).toBe(1);
    expect(num(r.rows[0].total)).toBe(100 + 51 - 1 - 2);
    expect(r.rows[0].status).toBe("aberto");
    expect(await saldo(p1)).toBe(antes);
  });

  it("link público mostra o orçamento só pelo token, sem login", async () => {
    await c.query("begin; set local role anon");
    const r = await c.query("select orcamento_publico($1) j", [orc.token_publico]);
    await c.query("commit");
    expect(r.rows[0].j.orcamento.numero).toBe(1);
    expect(r.rows[0].j.itens).toHaveLength(2);
    const nada = await c.query("select orcamento_publico(gen_random_uuid()) j");
    expect(nada.rows[0].j).toBeNull();
    await c.query("begin; set local role anon");
    const vis = await c.query("select count(*)::int n from vendas"); // RLS: visitante não enxerga nada
    await c.query("rollback");
    expect(vis.rows[0].n).toBe(0);
  });

  it("converte em venda mantendo o preço combinado, mesmo se o cadastro mudar", async () => {
    await c.query("update produtos set preco_venda = 120 where id=$1", [p1]);
    await como(c, balcao, () => c.query("select atualizar_status_orcamento($1, 'aprovado')", [orc.id]));
    const antes = await saldo(p1);
    const v = await finalizar(
      balcao,
      { orcamento_id: orc.id, desconto: 2 },
      [{ produto_id: p1, quantidade: 1 }, { produto_id: p2, quantidade: 2, desconto: 1 }],
      [{ forma: "dinheiro", valor: 148 }],
    );
    expect(num(v.total)).toBe(148);
    expect(await saldo(p1)).toBe(antes - 1);
    const o = await c.query("select status, venda_id from vendas where id=$1", [orc.id]);
    expect(o.rows[0]).toEqual({ status: "convertido", venda_id: v.id });
    // não converte duas vezes nem altera depois de convertido
    await expect(finalizar(balcao, { orcamento_id: orc.id }, [{ produto_id: p1, quantidade: 1 }], [{ forma: "pix", valor: 120 }])).rejects.toThrow(/convertido/);
    await expect(
      como(c, balcao, () => c.query("select salvar_orcamento($1, '{}', $2)", [orc.id, JSON.stringify([{ produto_id: p1, quantidade: 1 }])])),
    ).rejects.toThrow(/não pode mais ser alterado/);
  });
});
