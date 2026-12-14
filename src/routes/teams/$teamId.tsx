import PokemonSelect from "#vgclaw/components/PokemonSelect.tsx";
import { Button, Group, Stack } from "@mantine/core";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";

type RosterSlot = {
  id: string;
} | null;

function TeamPage() {
  const [i, setI] = useState(0);
  const [roster, setRoster] = useState<[RosterSlot, RosterSlot, RosterSlot, RosterSlot, RosterSlot, RosterSlot]>([null, null, null, null, null, null]);

  return (
    <Group>
      <Stack>
        {roster.map((slot, index) => slot === null ? <Button key={index} color="gray">N/A</Button> : <Button key={index} color={index === i ? 'blue' : 'red'} onClick={() => setI(index)}>{slot.id}</Button>)}
      </Stack>
      <Stack>
        <PokemonSelect value={roster[i]?.id} onChange={(id) => {
          if (id === null) {
            setRoster((r) => {
              r[i] = null;
              return r;
            })
            return;
          }
          setRoster((r) => {
            if (r[i] === null) {
              r[i] = { id };
              return r;
            }
            r[i].id = id;
            return r;
          })
        }} />
      </Stack>
    </Group>
  )
}

export const Route = createFileRoute('/teams/$teamId')({
  component: TeamPage
})
