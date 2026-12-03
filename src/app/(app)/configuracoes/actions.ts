"use server";
import { revalidatePath } from "next/cache";
import { supabaseAdmin, supabaseServer } from "@/lib/supabase/server";
import type { Papel } from "@/lib/types";

async function exigirAdmin() {
  const sb = await supabaseServer();
  const { data: papel } = await sb.rpc("papel_atual");
  if (papel !== "admin") throw new Error("Somente o administrador pode gerenciar usuários.");
}

export async function criarUsuario(form: FormData): Promise<{ erro?: string }> {
  try {
    await exigirAdmin();
    const email = String(form.get("email") || "").trim().toLowerCase();
    const senha = String(form.get("senha") || "");
    const nome = String(form.get("nome") || "").trim();
    const papel = String(form.get("papel") || "balcao") as Papel;
    if (!email || senha.length < 6 || !nome) return { erro: "Preencha nome, e-mail e senha (mínimo 6 caracteres)." };
    const { error } = await supabaseAdmin().auth.admin.createUser({
      email,
      password: senha,
      email_confirm: true,
      user_metadata: { nome, papel },
    });
    if (error) return { erro: error.message };
    revalidatePath("/configuracoes");
    return {};
  } catch (e) {
    return { erro: (e as Error).message };
  }
}

export async function redefinirSenha(id: string, senha: string): Promise<{ erro?: string }> {
  try {
    await exigirAdmin();
    if (senha.length < 6) return { erro: "A senha precisa ter ao menos 6 caracteres." };
    const { error } = await supabaseAdmin().auth.admin.updateUserById(id, { password: senha });
    return error ? { erro: error.message } : {};
  } catch (e) {
    return { erro: (e as Error).message };
  }
}
