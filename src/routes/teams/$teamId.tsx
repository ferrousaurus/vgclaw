import PokemonSelect from "#vgclaw/components/PokemonSelect.tsx";
import { Button, Group, Stack } from "@mantine/core";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";

type RosterSlot = {
  id: string;
} | null;

type Roster = [RosterSlot, RosterSlot, RosterSlot, RosterSlot, RosterSlot, RosterSlot]

function TeamPage() {
  const [i, setI] = useState(0);
  const [roster, setRoster] = useState<Roster>([null, null, null, null, null, null]);

  return (
    <Group>
      <Stack>
        {roster.map((slot, index) => slot === null ? <Button key={index} color={index === i ? "black" : "gray"} onClick={() => setI(index)}>N/A</Button> : <Button key={index} color={index === i ? 'blue' : 'red'} onClick={() => setI(index)}>{slot.id}</Button>)}
      </Stack>
      <Stack>
        <PokemonSelect value={roster[i]?.id} onChange={(id) => {
          if (id === null) {
            setRoster((r) => {
              const clone: Roster = [...r];
              clone[i] = null;
              return clone;
            })
            return;
          }
          setRoster((r) => {
            const clone: Roster = [...r];
            if (clone[i] === null) {
              clone[i] = { id };
              return clone;
            }
            clone[i].id = id;
            return clone;
          })
        }} />
      </Stack>
    </Group>
  )
}

export const Route = createFileRoute('/teams/$teamId')({
  component: TeamPage
})
