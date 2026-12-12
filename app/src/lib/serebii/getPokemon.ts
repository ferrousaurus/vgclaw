import { createServerFn } from "@tanstack/react-start";
import z from "zod";
import RedisClient from "../redis/client";

const getPokemon = createServerFn()
  .validator(z.object({
    game: z.string(),
    name: z.string()
  }))
  .handler(async ({ data }) => {  
    const url = `https://www.serebii.net/${data.game}/${data.name}`
    
    const exists = await RedisClient.exists(url)

    if (exists) {
      return await RedisClient.get(url)
    }

    const fetched = await fetch(url)
      .then((r) => {
        if (!r.ok) {
          throw new Error(`Failed to fetch: ${r.status} ${r.statusText}`)
        }
        return r;
      })
      .then((r) => r.text())

    await RedisClient.set(url, fetched);

    return fetched;
  })

export default getPokemon;
