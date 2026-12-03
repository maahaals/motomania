"use client";
import { useEffect, useRef } from "react";
import JsBarcode from "jsbarcode";
import { formatoCodigo, linhaMeio, type DadosEtiqueta, type ModeloEtiqueta } from "@/lib/etiquetas";

export function CodigoBarras({ codigo, alturaMm }: { codigo: string; alturaMm: number }) {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    try {
      JsBarcode(ref.current, codigo, {
        format: formatoCodigo(codigo),
        displayValue: false,
        margin: 0,
        height: 100,
        width: 2,
        flat: true,
      });
      // escala para ocupar o espaço disponível mantendo as barras nítidas
      ref.current.setAttribute("preserveAspectRatio", "none");
      const w = ref.current.getAttribute("width");
      ref.current.setAttribute("viewBox", `0 0 ${parseFloat(w ?? "200")} 100`);
      ref.current.removeAttribute("width");
      ref.current.removeAttribute("height");
    } catch {
      // código inválido para o formato: deixa em branco
    }
  }, [codigo]);
  return <svg ref={ref} style={{ width: "100%", height: `${alturaMm}mm`, display: "block" }} />;
}

/**
 * Etiqueta padrão Motomania:
 *  - Descrição (até 2 linhas)
 *  - LOCALIZAÇÃO | Nº FABRICANTE
 *  - Código de barras + número completo centralizado
 */
export function Etiqueta({ dado, modelo }: { dado: DadosEtiqueta; modelo: ModeloEtiqueta }) {
  const pad = Math.min(1.6, modelo.altura * 0.06);
  const fonte = Math.max(5.5, Math.min(8.5, modelo.altura * 0.27)); // pt
  const linhaMm = (fonte * 0.3528) * 1.15;
  const altBarra = Math.max(4, modelo.altura - 2 * pad - linhaMm * 4 - 0.8);
  return (
    <div
      style={{
        width: `${modelo.largura}mm`,
        height: `${modelo.altura}mm`,
        padding: `${pad}mm ${pad * 1.3}mm`,
        boxSizing: "border-box",
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        fontFamily: "Arial, Helvetica, sans-serif",
        color: "#000",
        lineHeight: 1.15,
      }}
    >
      <div
        style={{
          fontSize: `${fonte}pt`,
          fontWeight: 700,
          height: `${linhaMm * 2}mm`,
          overflow: "hidden",
          display: "-webkit-box",
          WebkitLineClamp: 2,
          WebkitBoxOrient: "vertical",
          textTransform: "uppercase",
        }}
      >
        {dado.descricao}
      </div>
      <div style={{ fontSize: `${fonte * 0.92}pt`, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", height: `${linhaMm}mm` }}>
        {linhaMeio(dado)}
      </div>
      <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "flex-end", marginTop: "0.4mm" }}>
        <CodigoBarras codigo={dado.codigo_barras} alturaMm={altBarra} />
        <div style={{ fontSize: `${fonte * 0.9}pt`, textAlign: "center", letterSpacing: "0.08em", fontFamily: "'Courier New', monospace", height: `${linhaMm}mm` }}>
          {dado.codigo_barras}
        </div>
      </div>
    </div>
  );
}
