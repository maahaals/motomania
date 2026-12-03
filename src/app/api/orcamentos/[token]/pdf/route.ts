import { readFile } from "node:fs/promises";
import path from "node:path";
import { renderToBuffer } from "@react-pdf/renderer";
import { buscarOrcamentoPublico } from "@/lib/orcamentoPublico";
import { OrcamentoPdf } from "@/lib/pdf/OrcamentoPdf";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

let logoCache: Buffer | null | undefined;
async function logo() {
  if (logoCache === undefined) {
    logoCache = await readFile(path.join(process.cwd(), "public/brand/motomania-logo.png")).catch(() => null);
  }
  return logoCache;
}

export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const d = await buscarOrcamentoPublico(token);
  if (!d) return new Response("Orçamento não encontrado.", { status: 404 });
  const pdf = await renderToBuffer(OrcamentoPdf({ d, logo: await logo() }));
  const baixar = new URL(request.url).searchParams.has("baixar");
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${baixar ? "attachment" : "inline"}; filename="orcamento-${d.orcamento.numero}-motomania.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
