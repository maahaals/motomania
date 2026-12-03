import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { provedorConfigurado } from "@/lib/fiscal/provedor";
import { PainelFiscal } from "./PainelFiscal";

export const metadata = { title: "Fiscal" };

export default async function Fiscal() {
  const sb = await supabaseServer();
  const { data: papel } = await sb.rpc("papel_atual");
  if (!["admin", "gerente", "balcao"].includes(papel as string)) redirect("/");
  return <PainelFiscal provedor={provedorConfigurado()} />;
}
