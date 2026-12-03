import { beforeAll, afterAll, describe, expect, it } from "vitest";
import type { Client } from "pg";
import { connect, criarUsuario, como, resetDb } from "./helpers";

let c: Client;
let admin: string;
let balcao: string;

beforeAll(async () => {
  resetDb();
  c = await connect();
  admin = await criarUsuario(c, "dono");
  balcao = await criarUsuario(c, "atendente", "balcao");
});
afterAll(async () => c?.end());

describe("gestão de usuários no banco", () => {
  it("admin cria usuário ativo, com papel e senha criptografada", async () => {
    const r = await como(c, admin, () =>
      c.query("select admin_criar_usuario('Mecanico@Loja.com', 'segredo123', 'Zé Mecânico', 'mecanico') id"),
    );
    const id = r.rows[0].id;
    const p = await c.query("select nome, papel, ativo, email from perfis where id=$1", [id]);
    expect(p.rows[0]).toEqual({ nome: "Zé Mecânico", papel: "mecanico", ativo: true, email: "mecanico@loja.com" });
    const s = await c.query(
      "select encrypted_password = extensions.crypt('segredo123', encrypted_password) ok from auth.users where id=$1", [id]);
    expect(s.rows[0].ok).toBe(true);
    const i = await c.query("select provider, identity_data->>'email' e from auth.identities where user_id=$1", [id]);
    expect(i.rows[0]).toEqual({ provider: "email", e: "mecanico@loja.com" });
  });

  it("recusa e-mail repetido, senha curta e quem não é admin", async () => {
    await expect(como(c, admin, () => c.query("select admin_criar_usuario('mecanico@loja.com', 'segredo123', 'X', 'balcao')")))
      .rejects.toThrow(/Já existe/);
    await expect(como(c, admin, () => c.query("select admin_criar_usuario('a@b.com', '123', 'X', 'balcao')")))
      .rejects.toThrow(/6 caracteres/);
    await expect(como(c, balcao, () => c.query("select admin_criar_usuario('b@b.com', 'segredo123', 'X', 'admin')")))
      .rejects.toThrow(/Permissão negada/);
  });

  it("admin redefine a senha; balcão não pode", async () => {
    await como(c, admin, () => c.query("select admin_redefinir_senha($1, 'novaSenha99')", [balcao]));
    const s = await c.query(
      "select encrypted_password = extensions.crypt('novaSenha99', encrypted_password) ok from auth.users where id=$1", [balcao]);
    expect(s.rows[0].ok).toBe(true);
    await expect(como(c, balcao, () => c.query("select admin_redefinir_senha($1, 'xxxxxxxx')", [admin])))
      .rejects.toThrow(/Permissão negada/);
  });
});
