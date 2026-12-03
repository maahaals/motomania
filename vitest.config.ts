import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // os testes de banco compartilham o mesmo Postgres local: um arquivo por vez
    fileParallelism: false,
  },
});
