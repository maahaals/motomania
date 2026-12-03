import { beforeAll, afterAll, describe, expect, it } from "vitest";
import type { Client } from "pg";
import { connect, criarUsuario, como, resetDb } from "./helpers";

let c: Client;
let admin: string;
let balcao: string;
let mecanico: string;

beforeAll(async () => {
  resetDb();
  c = await connect();
  admin = await criarUsuario(c, "dono", "balcao"); // primeiro usuário vira admin
  balcao = await criarUsuario(c, "atendente", "balcao");
  mecanico = await criarUsuario(c, "mecanico", "mecanico");
});
afterAll(async () => c?.end());

async function novoProduto(user: string, dados: Record<string, unknown>) {
  const cols = Object.keys(dados);
  const vals = Object.values(dados);
  const r = await como(c, user, () =>
    c.query(
      `insert into produtos (${cols.join(",")}) values (${cols.map((_, i) => `$${i + 1}`).join(",")}) returning id, codigo_barras`,
      vals,
    ),
  );
  return r.rows[0] as { id: number; codigo_barras: string };
}

describe("perfis", () => {
  it("usuário criado fora do sistema nasce inativo e sem acesso", async () => {
    const r = await c.query(
      `insert into auth.users (email, raw_user_meta_data) values ('intruso@x.com', '{"papel":"admin"}') returning id`,
    );
    const p = await c.query("select papel, ativo from perfis where id=$1", [r.rows[0].id]);
    expect(p.rows[0]).toEqual({ papel: "balcao", ativo: false });
    const vis = await como(c, r.rows[0].id, () => c.query("select count(*)::int n from produtos"));
    expect(vis.rows[0].n).toBe(0);
    await c.query("delete from auth.users where id=$1", [r.rows[0].id]);
  });

  it("primeiro usuário é admin, os demais respeitam o papel", async () => {
    const r = await c.query("select nome, papel from perfis order by created_at, nome");
    const papeis = Object.fromEntries(r.rows.map((x) => [x.nome, x.papel]));
    expect(papeis).toEqual({ dono: "admin", atendente: "balcao", mecanico: "mecanico" });
  });
});

describe("cadastro de produtos", () => {
  it("gera código de barras interno de 12 dígitos quando não informado", async () => {
    const p = await novoProduto(balcao, { descricao: "Manete de embreagem Titan", preco_venda: 25 });
    expect(p.codigo_barras).toMatch(/^\d{12}$/);
  });

  it("aceita código de fábrica e impede duplicidade, inclusive em códigos adicionais", async () => {
    const p = await novoProduto(balcao, { descricao: "Vela NGK CR7HSA", codigo_barras: "7891234567895" });
    await expect(novoProduto(balcao, { descricao: "Outra", codigo_barras: "7891234567895" })).rejects.toThrow();
    await como(c, balcao, () =>
      c.query("insert into produto_codigos_barras (codigo, produto_id) values ('ABC123', $1)", [p.id]),
    );
    await expect(novoProduto(balcao, { descricao: "Outra 2", codigo_barras: "ABC123" })).rejects.toThrow(/já pertence/);
    const r = await como(c, mecanico, () => c.query("select id from produto_por_codigo('ABC123')"));
    expect(r.rows[0].id).toBe(p.id);
  });

  it("saldo informado no cadastro gera movimento de cadastro inicial", async () => {
    const p = await novoProduto(balcao, { descricao: "Óleo 20W50 1L", estoque_atual: 12, preco_custo: 18.5 });
    const r = await c.query("select tipo, quantidade::float, saldo_posterior::float from movimentos_estoque where produto_id=$1", [p.id]);
    expect(r.rows).toEqual([{ tipo: "cadastro_inicial", quantidade: 12, saldo_posterior: 12 }]);
    const s = await c.query("select estoque_atual::float, custo_medio::float from produtos where id=$1", [p.id]);
    expect(s.rows[0]).toEqual({ estoque_atual: 12, custo_medio: 18.5 });
  });

  it("mecânico não cadastra produto; ninguém altera o saldo direto", async () => {
    await expect(novoProduto(mecanico, { descricao: "X" })).rejects.toThrow();
    const p = await novoProduto(balcao, { descricao: "Pastilha freio" });
    await expect(
      como(c, admin, () => c.query("update produtos set estoque_atual = 99 where id=$1", [p.id])),
    ).rejects.toThrow(/permission denied/);
    await expect(
      como(c, admin, () => c.query("select _movimentar_estoque($1, 5, 'ajuste')", [p.id])),
    ).rejects.toThrow(/permission denied/);
  });
});

describe("ajuste de estoque", () => {
  it("gerente/admin ajusta com motivo; balcão não pode", async () => {
    const p = await novoProduto(balcao, { descricao: "Corrente 428H", estoque_atual: 3 });
    await expect(
      como(c, balcao, () => c.query("select ajustar_estoque($1, 10, 'contagem')", [p.id])),
    ).rejects.toThrow(/Permissão negada/);
    await expect(como(c, admin, () => c.query("select ajustar_estoque($1, 10, '')", [p.id]))).rejects.toThrow(/motivo/);
    await como(c, admin, () => c.query("select ajustar_estoque($1, 10, 'contagem de inventário')", [p.id]));
    const r = await c.query("select estoque_atual::float from produtos where id=$1", [p.id]);
    expect(r.rows[0].estoque_atual).toBe(10);
    const m = await c.query("select quantidade::float from movimentos_estoque where produto_id=$1 and tipo='ajuste'", [p.id]);
    expect(m.rows[0].quantidade).toBe(7);
  });

  it("bloqueia saída sem saldo quando o parâmetro estiver ligado", async () => {
    const p = await novoProduto(balcao, { descricao: "Retentor bengala", estoque_atual: 1 });
    await c.query("select _movimentar_estoque($1, -2, 'venda')", [p.id]); // permitido por padrão
    await c.query(`update configuracoes set parametros = parametros || '{"bloquear_estoque_negativo": true}'`);
    await expect(c.query("select _movimentar_estoque($1, -1, 'venda')", [p.id])).rejects.toThrow(/Estoque insuficiente/);
    await c.query(`update configuracoes set parametros = parametros || '{"bloquear_estoque_negativo": false}'`);
  });

  it("custo médio ponderado nas entradas por nota", async () => {
    const p = await novoProduto(balcao, { descricao: "Kit relação", estoque_atual: 10, preco_custo: 100 });
    await c.query("select _movimentar_estoque($1, 10, 'entrada_nota', 120)", [p.id]);
    const r = await c.query("select estoque_atual::float, custo_medio::float, preco_custo::float from produtos where id=$1", [p.id]);
    expect(r.rows[0]).toEqual({ estoque_atual: 20, custo_medio: 110, preco_custo: 120 });
  });

  it("reserva reduz o disponível sem mexer no saldo", async () => {
    const p = await novoProduto(balcao, { descricao: "Cabo de acelerador", estoque_atual: 5 });
    await c.query("select _reservar_estoque($1, 2)", [p.id]);
    const r = await c.query("select estoque_atual::float, estoque_reservado::float, estoque_disponivel::float from vw_produtos where id=$1", [p.id]);
    expect(r.rows[0]).toEqual({ estoque_atual: 5, estoque_reservado: 2, estoque_disponivel: 3 });
  });
});

describe("pesquisa de produtos", () => {
  beforeAll(async () => {
    const g = await c.query("insert into grupos (nome) values ('Carenagem'), ('Motor') returning id");
    const m = await c.query("insert into marcas (nome) values ('Honda'), ('Sportive') returning id");
    await novoProduto(balcao, {
      descricao: "Paralama dianteiro Titan 150 vermelho", aplicacao: "CG Titan 150 2004 a 2008",
      numero_fabricante: "61100-KVS-901", numero_original: "61100KVS900ZA", grupo_id: g.rows[0].id, marca_id: m.rows[0].id,
      localizacao: "P4B1", preco_venda: 89.9,
    });
    await novoProduto(balcao, {
      descricao: "Pistão com anéis Titan 125", aplicacao: "Titan 125 2000/2004", numero_fabricante: "13101-KRS-000",
      grupo_id: g.rows[1].id, marca_id: m.rows[1].id, localizacao: "EXPOSITOR 7",
    });
  });

  const busca = (termo: string, criterio = "geral", grupo: number | null = null) =>
    como(c, mecanico, () =>
      c.query("select descricao from pesquisar_produtos($1, $2, $3)", [termo, criterio, grupo]),
    ).then((r) => r.rows.map((x) => x.descricao as string));

  it("descrição parcial: palavras em qualquer ordem, sem acento/maiúsculas", async () => {
    expect(await busca("titan paralama", "descricao_parcial")).toEqual(["Paralama dianteiro Titan 150 vermelho"]);
    expect(await busca("PISTAO aneis", "descricao_parcial")).toEqual(["Pistão com anéis Titan 125"]);
  });

  it("descrição exata: frase na ordem digitada", async () => {
    expect(await busca("titan paralama", "descricao_exata")).toEqual([]);
    expect(await busca("paralama dianteiro", "descricao_exata")).toHaveLength(1);
  });

  it("utilização, nº original e nº fabricante (ignora traços)", async () => {
    expect(await busca("titan 2004", "utilizacao")).toHaveLength(2);
    expect(await busca("61100-kvs-900", "numero_original")).toHaveLength(1);
    expect(await busca("13101KRS", "numero_fabricante")).toEqual(["Pistão com anéis Titan 125"]);
  });

  it("filtro por grupo combinado com o critério", async () => {
    const g = await c.query("select id from grupos where nome='Motor'");
    expect(await busca("titan", "descricao_parcial", g.rows[0].id)).toEqual(["Pistão com anéis Titan 125"]);
  });
});
