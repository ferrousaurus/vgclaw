import HeldItemSelect from "#vgclaw/components/HeldItemSelect.tsx";
import PokemonAbilitySelect from "#vgclaw/components/PokemonAbilitySelect.tsx";
import PokemonMoveSelect from "#vgclaw/components/PokemonMoveSelect.tsx";
import PokemonSelect from "#vgclaw/components/PokemonSelect.tsx";
import { Button, Group, Slider, Stack } from "@mantine/core";
import { Sprites } from "@pkmn/img";
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";

type MoveSlot = { id: string } | null;

type RosterSlot = {
  id: string;
  ability: { id: string } | null;
  moves: [MoveSlot, MoveSlot, MoveSlot, MoveSlot];
  item: { id: string } | null;
  hp: number;
  atk: number;
  def: number;
  spa: number;
  spd: number;
  spe: number;
} | null;

type Roster = [RosterSlot, RosterSlot, RosterSlot, RosterSlot, RosterSlot, RosterSlot];

const maxStatPoints = 66;
const stats = [
  ["hp", "HP"],
  ["atk", "Atk"],
  ["def", "Def"],
  ["spa", "SpA"],
  ["spd", "SpD"],
  ["spe", "Spe"],
] as const;

function TeamPage() {
  const [roster, setRoster] = useState<Roster>([null, null, null, null, null, null]);
  const [activeIndex, setActiveIndex] = useState(0);

  const selected = useMemo(() => roster[activeIndex], [roster, activeIndex]);

  return (
    <Group align="flex-start">
      <Stack>
        {roster.map((slot, index) => {
          const isDefined = index === activeIndex;
          if (slot === null) {
            return (
              <Button
                key={index}
                color={isDefined ? "black" : "gray"}
                onClick={() => setActiveIndex(index)}
              >
                N/A
              </Button>
            );
          }

          const sprite = Sprites.getPokemon(slot.id, { gen: isDefined ? "gen5ani" : "gen5" });

          return (
            <Button
              key={index}
              color={isDefined ? "blue" : "red"}
              leftSection={<img src={sprite.url} width={sprite.w} height={sprite.h} />}
              onClick={() => setActiveIndex(index)}
            >
              {slot.id}
            </Button>
          );
        })}
      </Stack>
      <Stack>
        <PokemonSelect
          value={selected?.id}
          onChange={(id) => {
            setRoster((r) => {
              const clone: Roster = [...r];
              clone[activeIndex] =
                id === null
                  ? null
                  : {
                      id,
                      ability: null,
                      moves: [null, null, null, null],
                      item: null,
                      hp: 0,
                      atk: 0,
                      def: 0,
                      spa: 0,
                      spd: 0,
                      spe: 0,
                    };
              return clone;
            });
          }}
        />
        {selected && (
          <Group>
            <div>Ability</div>
            <PokemonAbilitySelect
              pokemon={selected?.id}
              onChange={(id) => {
                setRoster((r) => {
                  const clone: Roster = [...r];
                  if (r[activeIndex] !== null) {
                    r[activeIndex].ability = id === null ? null : { id };
                  }
                  return clone;
                });
              }}
            />
          </Group>
        )}
        {selected?.moves.map((m, i) => (
          <Group key={i}>
            <div>Move</div>
            <PokemonMoveSelect
              pokemon={selected?.id}
              value={m?.id}
              onChange={(id) => {
                setRoster((r) => {
                  const clone: Roster = [...r];
                  if (r[i] !== null) {
                    r[i].moves[i] = id === null ? null : { id };
                  }
                  return clone;
                });
              }}
            />
          </Group>
        ))}
        {selected && (
          <Group>
            <div>Held Item</div>
            <HeldItemSelect
              value={selected.item?.id}
              onChange={(id) => {
                setRoster((r) => {
                  const clone: Roster = [...r];
                  selected.item = id === null ? null : { id };
                  return clone;
                });
              }}
            />
          </Group>
        )}
        {selected &&
          stats.map(([stat, label]) => (
            <Group key={stat}>
              <div>{label}</div>
              <Slider
                flex={1}
                thumbLabel={label}
                value={selected[stat]}
                max={32}
                onChange={(value) => {
                  setRoster((r) => {
                    const slot = r[activeIndex];
                    if (!slot) {
                      return r;
                    }
                    const total = stats.reduce((sum, [key]) => sum + slot[key], 0);
                    const remaining = maxStatPoints - total;
                    const nextValue = Math.min(value, slot[stat] + remaining);
                    const clone: Roster = [...r];
                    clone[activeIndex] = { ...slot, [stat]: nextValue };
                    return clone;
                  });
                }}
              />
            </Group>
          ))}
      </Stack>
    </Group>
  );
}

export const Route = createFileRoute("/teams/$teamId")({
  component: TeamPage,
});
