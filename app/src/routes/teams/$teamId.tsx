import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import getPokemon from "../../lib/serebii/getPokemon";
import { Box } from "@mantine/core";

function TeamPage() {
  const { isSuccess, data } = useQuery({
    queryKey: ['team'],
    queryFn: async () => await getPokemon({
      data: {

        game: "pokedex-champions",
        name: "venusaur"
      }
    })
  })

  return isSuccess ? <Box>{data}</Box> : <Box>Loading</Box>
}

export const Route = createFileRoute('/teams/$teamId')({
  component: TeamPage
})
