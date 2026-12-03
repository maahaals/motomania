import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
export const dinheiro = (v: number | string | null | undefined) => brl.format(Number(v ?? 0));

export function quantidade(v: number | string | null | undefined) {
  const n = Number(v ?? 0);
  return Number.isInteger(n) ? String(n) : n.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
}

/** Converte "1.234,56" ou "1234.56" em número. */
export function parseNumero(v: string | number | null | undefined): number {
  if (typeof v === "number") return v;
  if (!v) return 0;
  const s = String(v).trim();
  const normal = s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s;
  const n = Number(normal);
  return Number.isFinite(n) ? n : 0;
}

export const dataHora = (v: string | null | undefined) =>
  v ? new Date(v).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "";

/** Mensagem amigável a partir de um erro do Supabase/Postgres. */
export function mensagemErro(e: unknown): string {
  const err = e as { message?: string; code?: string } | null;
  if (!err) return "Erro desconhecido.";
  if (err.code === "23505") return "Já existe um registro com esse valor (código duplicado).";
  if (err.code === "42501" || /permission denied/i.test(err.message ?? ""))
    return "Você não tem permissão para esta operação.";
  return err.message ?? String(e);
}
