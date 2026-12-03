"use client";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { lerFila } from "@/lib/filaEtiquetas";
import { modeloPorId, montarEtiquetas, paginar, type DadosEtiqueta } from "@/lib/etiquetas";
import { Etiqueta } from "@/components/etiquetas/Etiqueta";

function Impressao() {
  const sp = useSearchParams();
  const modelo = modeloPorId(sp.get("modelo"));
  const pular = Number(sp.get("pular") || 0);
  const dx = Number(sp.get("dx") || 0);
  const dy = Number(sp.get("dy") || 0);
  const [lista, setLista] = useState<(DadosEtiqueta | null)[] | null>(null);

  useEffect(() => {
    const fila = lerFila();
    if (!fila.length) return setLista([]);
    supabaseBrowser()
      .from("produtos")
      .select("id, descricao, localizacao, numero_fabricante, codigo_barras")
      .in("id", fila.map((f) => f.id))
      .then(({ data }) => {
        const mapa = new Map<number, DadosEtiqueta>((data ?? []).map((p: DadosEtiqueta & { id: number }) => [p.id, p]));
        const itens = fila.filter((f) => mapa.has(f.id)).map((f) => ({ dado: mapa.get(f.id)!, qtd: f.qtd }));
        setLista(montarEtiquetas(itens, modelo.modo === "a4" ? pular : 0));
      });
  }, [modelo.modo, pular]);

  useEffect(() => {
    if (lista && lista.length) {
      const t = setTimeout(() => window.print(), 400);
      return () => clearTimeout(t);
    }
  }, [lista]);

  if (!lista) return <p style={{ padding: 20 }}>Preparando etiquetas...</p>;
  if (!lista.length) return <p style={{ padding: 20 }}>A fila de etiquetas está vazia.</p>;

  const porPagina = modelo.colunas * modelo.linhas;
  const paginas = paginar(lista, porPagina);
  const pagW = modelo.modo === "a4" ? 210 : modelo.largura;
  const pagH = modelo.modo === "a4" ? 297 : modelo.altura;

  return (
    <>
      <style>{`
        @page { size: ${pagW}mm ${pagH}mm; margin: 0; }
        html, body { margin: 0; padding: 0; background: #888; }
        .pagina { position: relative; width: ${pagW}mm; height: ${pagH}mm; background: #fff; overflow: hidden; margin: 8mm auto; box-shadow: 0 2px 8px rgba(0,0,0,.3); page-break-after: always; break-after: page; }
        .cel { position: absolute; }
        @media screen { .cel { outline: 1px dashed #ddd; } }
        @media print { html, body { background: #fff; } .pagina { margin: 0; box-shadow: none; } .aviso { display: none; } }
      `}</style>
      <div className="aviso" style={{ textAlign: "center", padding: 8, color: "#fff", fontFamily: "sans-serif", fontSize: 13 }}>
        Na janela de impressão use: escala 100% (tamanho real), margens &quot;Nenhuma&quot;, sem cabeçalho/rodapé.
      </div>
      {paginas.map((pag, pi) => (
        <div className="pagina" key={pi}>
          {pag.map((e, i) => {
            const col = i % modelo.colunas;
            const lin = Math.floor(i / modelo.colunas);
            const x = modelo.margemEsquerda + col * (modelo.largura + modelo.espacoHorizontal) + dx;
            const y = modelo.margemSuperior + lin * (modelo.altura + modelo.espacoVertical) + dy;
            return (
              <div className="cel" key={i} style={{ left: `${x}mm`, top: `${y}mm` }}>
                {e && <Etiqueta dado={e} modelo={modelo} />}
              </div>
            );
          })}
        </div>
      ))}
    </>
  );
}

export default function ImprimirEtiquetas() {
  return (
    <Suspense>
      <Impressao />
    </Suspense>
  );
}
