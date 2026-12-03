import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { ConfigLoja } from "./ConfigLoja";
import { provedorConfigurado } from "@/lib/fiscal/provedor";
import { Usuarios } from "./Usuarios";
import type { Perfil } from "@/lib/types";

export const metadata = { title: "Configurações" };

export default async function Configuracoes() {
  const sb = await supabaseServer();
  const { data: papel } = await sb.rpc("papel_atual");
  if (papel !== "admin" && papel !== "gerente") redirect("/");
  const [{ data: config }, { data: perfis }] = await Promise.all([
    sb.from("configuracoes").select("*").eq("id", 1).single(),
    sb.from("perfis").select("id, nome, email, papel, ativo").order("nome"),
  ]);
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <h1 className="text-2xl font-bold">Configurações</h1>
      <ConfigLoja config={config} provedor={provedorConfigurado()} />
      <Usuarios perfis={(perfis ?? []) as Perfil[]} souAdmin={papel === "admin"} />
    </div>
  );
}
