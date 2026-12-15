import { defineConfig } from "@hey-api/openapi-ts";

export default defineConfig([
  {
    input: "https://raw.githubusercontent.com/PokeAPI/pokeapi/refs/heads/master/openapi.yml",
    output: "src/clients/pokeapi",
    plugins: [
      {
        name: "@hey-api/client-fetch",
        runtimeConfigPath: "#vgclaw/lib/pokeapi/client-config.ts",
      },
      "@tanstack/react-query",
    ],
  },
]);
