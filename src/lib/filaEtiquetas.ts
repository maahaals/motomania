"use client";
import { useEffect, useState } from "react";

/** Fila de etiquetas a imprimir (fica salva neste computador). */
export interface ItemFila {
  id: number;
  qtd: number;
}
const CHAVE = "motomania:fila-etiquetas";
const EVENTO = "motomania:fila-etiquetas";

export function lerFila(): ItemFila[] {
  if (typeof window === "undefined") return [];
  try {
    return JSON.parse(localStorage.getItem(CHAVE) || "[]");
  } catch {
    return [];
  }
}
export function salvarFila(f: ItemFila[]) {
  localStorage.setItem(CHAVE, JSON.stringify(f.filter((i) => i.qtd > 0)));
  window.dispatchEvent(new Event(EVENTO));
}
export function adicionarNaFila(id: number, qtd = 1) {
  const f = lerFila();
  const i = f.find((x) => x.id === id);
  if (i) i.qtd += qtd;
  else f.push({ id, qtd });
  salvarFila(f);
}
export function useFilaEtiquetas() {
  const [fila, setFila] = useState<ItemFila[]>([]);
  useEffect(() => {
    const at = () => setFila(lerFila());
    at();
    window.addEventListener(EVENTO, at);
    window.addEventListener("storage", at);
    return () => {
      window.removeEventListener(EVENTO, at);
      window.removeEventListener("storage", at);
    };
  }, []);
  return fila;
}
