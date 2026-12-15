import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const pokeApiPathInput = z.object({ pathAndQuery: z.string().min(1).max(1024) });

export const fetchPokeApiFromServer = createServerFn({ method: "GET" })
  .validator(pokeApiPathInput)
  .handler(async ({ data }) => {
    const { fetchPokeApiBridgeResource } = await import("#vgclaw/lib/pokeapi/bridge.ts");
    return fetchPokeApiBridgeResource(data.pathAndQuery);
  });
