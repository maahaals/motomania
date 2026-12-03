import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    // os testes de banco compartilham o mesmo Postgres local: um arquivo por vez
    fileParallelism: false,
  },
});
