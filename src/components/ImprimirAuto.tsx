"use client";
import { useEffect } from "react";

/** Abre a janela de impressão assim que a página carrega. */
export function ImprimirAuto() {
  useEffect(() => {
    const t = setTimeout(() => window.print(), 500);
    return () => clearTimeout(t);
  }, []);
  return null;
}
