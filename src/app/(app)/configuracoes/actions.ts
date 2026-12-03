"use server";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { mensagemErro } from "@/lib/utils";
import type { Papel } from "@/lib/types";

// A permissão (somente administrador) é conferida no próprio banco.
export async function criarUsuario(form: FormData): Promise<{ erro?: string }> {
  const sb = await supabaseServer();
  const { error } = await sb.rpc("admin_criar_usuario", {
    p_email: String(form.get("email") || ""),
    p_senha: String(form.get("senha") || ""),
    p_nome: String(form.get("nome") || ""),
    p_papel: String(form.get("papel") || "balcao") as Papel,
  });
  if (error) return { erro: mensagemErro(error) };
  revalidatePath("/configuracoes");
  return {};
}

export async function redefinirSenha(id: string, senha: string): Promise<{ erro?: string }> {
  const sb = await supabaseServer();
  const { error } = await sb.rpc("admin_redefinir_senha", { p_id: id, p_senha: senha });
  return error ? { erro: mensagemErro(error) } : {};
}
