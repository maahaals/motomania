import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // react-pdf roda só no servidor (rota do PDF do orçamento)
  serverExternalPackages: ["@react-pdf/renderer"],
  // a logo PNG é lida do disco pela rota do PDF; garante que vá junto no deploy
  outputFileTracingIncludes: {
    "/api/orcamentos/[token]/pdf": ["./public/brand/motomania-logo.png"],
  },
};

export default nextConfig;
