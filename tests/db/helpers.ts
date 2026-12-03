import { Client } from "pg";
import { execSync } from "node:child_process";

export const DB = process.env.TEST_DB ?? "motomania_test";

export function resetDb() {
  execSync("./scripts/db-reset-local.sh", { stdio: "pipe" });
}

export async function connect() {
  const c = new Client({ host: "127.0.0.1", user: "postgres", password: "postgres", database: DB });
  await c.connect();
  return c;
}

/** Cria um usuário no "auth" e devolve o id (o primeiro vira admin). */
export async function criarUsuario(c: Client, nome: string, papel = "balcao") {
  const r = await c.query(
    `insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id`,
    [`${nome}@teste.local`, { nome, papel }],
  );
  const id = r.rows[0].id as string;
  // simula o administrador definindo papel e ativando (tela de Configurações)
  await c.query(
    "update perfis set papel = $2, ativo = true where id = $1 and exists (select 1 from perfis where papel = 'admin' and id <> $1)",
    [id, papel],
  );
  return id;
}

/** Executa como um usuário autenticado (RLS aplicada), dentro de uma transação. */
export async function como<T>(c: Client, userId: string, fn: () => Promise<T>): Promise<T> {
  await c.query("begin");
  try {
    await c.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId]);
    await c.query("set local role authenticated");
    const r = await fn();
    await c.query("commit");
    return r;
  } catch (e) {
    await c.query("rollback");
    throw e;
  }
}
