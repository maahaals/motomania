import { beforeAll, afterAll, describe, expect, it } from "vitest";
import type { Client } from "pg";
import { connect, criarUsuario, como, resetDb } from "./helpers";

let c: Client;
let admin: string;
let balcao: string;
let mecanico: string;
let cliente: number;
let tec1: number;
let tec2: number;
let alinhamento: number;
let pastilha: number; // preço 40, estoque 10
let oleo: number; // preço 30, estoque 20

const num = (v: unknown) => Number(v);

beforeAll(async () => {
  resetDb();
  c = await connect();
  admin = await criarUsuario(c, "dono");
  balcao = await criarUsuario(c, "atendente", "balcao");
  mecanico = await criarUsuario(c, "mecanico", "mecanico");
  cliente = (await c.query("insert into clientes (nome, cpf_cnpj, celular) values ('Maria Moto', '52998224725', '62999990000') returning id")).rows[0].id;
  tec1 = (await como(c, admin, () => c.query("insert into tecnicos (nome, comissao_servico_pct, comissao_peca_pct) values ('Zé', 30, 5) returning id"))).rows[0].id;
  tec2 = (await como(c, admin, () => c.query("insert into tecnicos (nome) values ('Tião') returning id"))).rows[0].id;
  alinhamento = (await como(c, admin, () =>
    c.query("insert into servicos (descricao, cobranca, valor) values ('Alinhamento de chassi', 'servico', 150) returning id"))).rows[0].id;
  pastilha = (await c.query("insert into produtos (descricao, preco_venda, preco_custo, estoque_atual) values ('Pastilha freio', 40, 15, 10) returning id")).rows[0].id;
  oleo = (await c.query("insert into produtos (descricao, preco_venda, preco_custo, estoque_atual) values ('Óleo 20W50', 30, 12, 20) returning id")).rows[0].id;
});
afterAll(async () => c?.end());

const estoque = async (id: number) =>
  (await c.query("select estoque_atual::float atual, estoque_reservado::float reservado from produtos where id=$1", [id])).rows[0];

function salvar(user: string, id: number | null, dados: Record<string, unknown>, servicos: unknown[], pecas: unknown[]) {
  return como(c, user, () =>
    c.query("select * from salvar_os($1, $2, $3, $4)", [id, JSON.stringify(dados), JSON.stringify(servicos), JSON.stringify(pecas)]),
  ).then((r) => r.rows[0]);
}

const dadosBase = () => ({
  cliente_id: cliente,
  prioridade: "alta",
  tecnico_id: tec1,
  veiculo: { modelo: "Titan 125", ano: "2004", marca: "Honda", placa: "abc-1d23", cor: "Vermelha", km: "45.300" },
  acessorios: "Capacete",
  defeito: "Barulho no freio",
  deslocamento: 20,
  guincho: 0,
  outros: 5,
  desconto: 0,
});

describe("ordem de serviço", () => {
  let osId: number;

  it("abre aguardando autorização: peças ficam reservadas, moto é cadastrada", async () => {
    const os = await salvar(balcao, null, dadosBase(),
      [{ servico_id: alinhamento, cobranca: "servico", quantidade: 1, valor_unitario: 150, tecnico_id: tec1 },
       { descricao: "Mão de obra revisão", cobranca: "hora", quantidade: 1.5, valor_unitario: 80, desconto: 10, tecnico_id: tec2 }],
      [{ produto_id: pastilha, quantidade: 2, tecnico_id: tec1 }, { produto_id: oleo, quantidade: 1, tecnico_id: tec2 }]);
    osId = os.id;
    expect(os.status).toBe("aguardando_autorizacao");
    expect(num(os.numero)).toBe(1);
    expect(os.veiculo_placa).toBe("ABC1D23");
    expect(os.veiculo_km).toBe(45300);
    // MO: 150 + 120 = 270 ; peças: 80 + 30 = 110 ; extras: 25 ; desc itens 10 => 395
    expect([num(os.total_mao_obra), num(os.total_pecas), num(os.desconto_itens), num(os.total)]).toEqual([270, 110, 10, 395]);
    expect(await estoque(pastilha)).toEqual({ atual: 10, reservado: 2 });
    expect(await estoque(oleo)).toEqual({ atual: 20, reservado: 1 });
    const v = await c.query("select modelo, placa, km from veiculos where cliente_id=$1", [cliente]);
    expect(v.rows).toEqual([{ modelo: "Titan 125", placa: "ABC1D23", km: 45300 }]);
    const s = await c.query("select descricao from os_servicos where os_id=$1 order by ordem", [osId]);
    expect(s.rows[0].descricao).toBe("Alinhamento de chassi");
  });

  it("alterar as peças antes da autorização só ajusta a reserva", async () => {
    await salvar(balcao, osId, dadosBase(),
      [{ servico_id: alinhamento, cobranca: "servico", quantidade: 1, valor_unitario: 150, tecnico_id: tec1 }],
      [{ produto_id: pastilha, quantidade: 3, tecnico_id: tec1 }]);
    expect(await estoque(pastilha)).toEqual({ atual: 10, reservado: 3 });
    expect(await estoque(oleo)).toEqual({ atual: 20, reservado: 0 });
    const m = await c.query("select count(*)::int n from movimentos_estoque where tipo='os'");
    expect(m.rows[0].n).toBe(0);
  });

  it("exige técnico em cada serviço e peça", async () => {
    await expect(salvar(balcao, osId, dadosBase(), [{ descricao: "X", quantidade: 1, valor_unitario: 10 }], []))
      .rejects.toThrow(/técnico responsável pelo serviço/);
    await expect(salvar(balcao, osId, dadosBase(), [], [{ produto_id: oleo, quantidade: 1 }]))
      .rejects.toThrow(/técnico responsável pela peça/);
  });

  it("mecânico respeita o limite de desconto", async () => {
    await expect(salvar(mecanico, osId, { ...dadosBase(), desconto: 100 },
      [{ servico_id: alinhamento, quantidade: 1, valor_unitario: 150, tecnico_id: tec1 }],
      [{ produto_id: pastilha, quantidade: 3, tecnico_id: tec1 }])).rejects.toThrow(/acima do limite/);
  });

  it("autorizar (em andamento) baixa as peças reservadas", async () => {
    const os = await como(c, mecanico, () => c.query("select * from mudar_status_os($1, 'em_andamento', 'Cliente aprovou por telefone')", [osId])).then((r) => r.rows[0]);
    expect(os.status).toBe("em_andamento");
    expect(os.estoque_baixado).toBe(true);
    expect(os.autorizada_em).not.toBeNull();
    expect(await estoque(pastilha)).toEqual({ atual: 7, reservado: 0 });
    const h = await c.query("select status_anterior, status_novo, observacao from os_historico where os_id=$1 order by id", [osId]);
    expect(h.rows.at(-1)).toEqual({ status_anterior: "aguardando_autorizacao", status_novo: "em_andamento", observacao: "Cliente aprovou por telefone" });
  });

  it("depois de autorizada, mudanças nas peças movimentam o saldo pela diferença", async () => {
    await salvar(balcao, osId, dadosBase(),
      [{ servico_id: alinhamento, cobranca: "servico", quantidade: 1, valor_unitario: 150, tecnico_id: tec1 }],
      [{ produto_id: pastilha, quantidade: 1, tecnico_id: tec1 }, { produto_id: oleo, quantidade: 2, tecnico_id: tec2 }]);
    expect(await estoque(pastilha)).toEqual({ atual: 9, reservado: 0 });
    expect(await estoque(oleo)).toEqual({ atual: 18, reservado: 0 });
    const m = await c.query("select tipo, quantidade::float q from movimentos_estoque where origem_tipo='os' and origem_id=$1 order by id", [osId]);
    expect(m.rows).toEqual([
      { tipo: "os", q: -3 },            // baixa na autorização
      { tipo: "estorno_os", q: 2 },     // pastilha 3 -> 1
      { tipo: "os", q: -2 },            // óleo 0 -> 2
    ]);
  });

  it("não volta para aguardando autorização depois da baixa", async () => {
    await expect(como(c, balcao, () => c.query("select mudar_status_os($1, 'aguardando_autorizacao')", [osId])))
      .rejects.toThrow(/já autorizada/);
  });

  it("adiantamento reduz o restante; entrega exige receber o restante e calcula a garantia", async () => {
    await expect(como(c, mecanico, () => c.query("select registrar_adiantamento_os($1, 'pix', 100)", [osId])))
      .rejects.toThrow(/Permissão negada/);
    const a = await como(c, balcao, () => c.query("select * from registrar_adiantamento_os($1, 'pix', 100)", [osId])).then((r) => r.rows[0]);
    // MO 150 + peças 40 + 60 + extras 25 = 275
    expect([num(a.total), num(a.adiantamento)]).toEqual([275, 100]);
    await expect(como(c, balcao, () =>
      c.query("select entregar_os($1, $2)", [osId, JSON.stringify([{ forma: "dinheiro", valor: 100 }])]))).rejects.toThrow(/diferentes do valor a receber/);
    const e = await como(c, balcao, () =>
      c.query("select * from entregar_os($1, $2)", [osId, JSON.stringify([{ forma: "dinheiro", valor: 175 }])])).then((r) => r.rows[0]);
    expect(e.status).toBe("entregue");
    expect(e.saida_em).not.toBeNull();
    const g = await c.query("select garantia_ate = current_date + 90 ok from ordens_servico where id=$1", [osId]);
    expect(g.rows[0].ok).toBe(true);
    await expect(salvar(admin, osId, dadosBase(), [], [])).rejects.toThrow(/entregue e não pode ser alterada/);
  });

  it("nova O.S. da mesma placa reaproveita a moto do cliente", async () => {
    const os = await salvar(balcao, null, { ...dadosBase(), veiculo: { modelo: "Titan 125", placa: "ABC1D23", km: 47000 } }, [], []);
    const v = await c.query("select count(*)::int n, max(km) km from veiculos where cliente_id=$1", [cliente]);
    expect(v.rows[0]).toEqual({ n: 1, km: 47000 });
    expect(num(os.numero)).toBe(2);
  });

  it("cancelar antes da autorização libera a reserva (balcão pode)", async () => {
    const os = await salvar(balcao, null, dadosBase(), [], [{ produto_id: oleo, quantidade: 4, tecnico_id: tec1 }]);
    expect(await estoque(oleo)).toEqual({ atual: 18, reservado: 4 });
    await expect(como(c, balcao, () => c.query("select cancelar_os($1, '')", [os.id]))).rejects.toThrow(/motivo/);
    await como(c, balcao, () => c.query("select cancelar_os($1, 'Cliente desistiu')", [os.id]));
    expect(await estoque(oleo)).toEqual({ atual: 18, reservado: 0 });
  });

  it("cancelar depois da autorização devolve ao estoque e exige gerente", async () => {
    const os = await salvar(balcao, null, { ...dadosBase(), status: "em_andamento" }, [], [{ produto_id: oleo, quantidade: 3, tecnico_id: tec1 }]);
    expect(os.status).toBe("em_andamento");
    expect(await estoque(oleo)).toEqual({ atual: 15, reservado: 0 });
    await expect(como(c, balcao, () => c.query("select cancelar_os($1, 'erro')", [os.id]))).rejects.toThrow(/Permissão negada/);
    await como(c, admin, () => c.query("select cancelar_os($1, 'Lançada errada')", [os.id]));
    expect(await estoque(oleo)).toEqual({ atual: 18, reservado: 0 });
    const st = await c.query("select status from ordens_servico where id=$1", [os.id]);
    expect(st.rows[0].status).toBe("cancelada");
  });

  it("bloqueio de estoque negativo considera as reservas", async () => {
    await c.query(`update configuracoes set parametros = parametros || '{"bloquear_estoque_negativo": true}'`);
    await expect(salvar(balcao, null, dadosBase(), [], [{ produto_id: pastilha, quantidade: 50, tecnico_id: tec1 }]))
      .rejects.toThrow(/Estoque insuficiente/);
    await c.query(`update configuracoes set parametros = parametros || '{"bloquear_estoque_negativo": false}'`);
  });

  it("link público mostra a O.S. só pelo token; visitante não lê as tabelas", async () => {
    const t = (await c.query("select token_publico from ordens_servico where id=$1", [osId])).rows[0].token_publico;
    await c.query("begin");
    await c.query("set local role anon");
    const r = await c.query("select os_publica($1) j", [t]);
    await expect(c.query("select count(*) from ordens_servico")).rejects.toThrow(/permission denied/);
    await c.query("rollback");
    expect(r.rows[0].j.os.numero).toBe(1);
    expect(r.rows[0].j.os.placa).toBe("ABC1D23");
    expect(r.rows[0].j.pecas).toHaveLength(2);
  });

  it("técnicos e serviços padrão: só gerente/admin cadastram", async () => {
    await expect(como(c, balcao, () => c.query("insert into tecnicos (nome) values ('X')"))).rejects.toThrow();
    await expect(como(c, mecanico, () => c.query("insert into servicos (descricao) values ('X')"))).rejects.toThrow();
    const r = await como(c, mecanico, () => c.query("select count(*)::int n from vw_os"));
    expect(r.rows[0].n).toBeGreaterThan(0);
  });
});
