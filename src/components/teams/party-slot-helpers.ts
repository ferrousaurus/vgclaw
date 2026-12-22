import { getRosterReference, type RosterReferenceKind } from "#vgclaw/lib/teams/identifiers.ts";
import { getNature, getSpecies, listNatures } from "#vgclaw/lib/teams/dex-reference.ts";
import { maxStatPoints, type Roster, type RosterSlot } from "#vgclaw/lib/teams/roster.ts";
import { Sprites } from "@pkmn/img";

const slotStatOrder = [
  ["hp", "HP"],
  ["atk", "ATK"],
  ["def", "DEF"],
  ["spa", "SPA"],
  ["spd", "SPD"],
  ["spe", "SPE"],
] as const;

export const editorStats = [
  ["hp", "HP"],
  ["atk", "Atk"],
  ["def", "Def"],
  ["spa", "SpA"],
  ["spd", "SpD"],
  ["spe", "Spe"],
] as const;

export type StatKey = (typeof editorStats)[number][0];

const statLabels: Record<string, string> = Object.fromEntries(editorStats);

export const natureOptions = listNatures().map(({ id, name, plus, minus }) => ({
  value: id,
  label:
    plus && minus ? `${name} (+${statLabels[plus]}, −${statLabels[minus]})` : `${name} (neutral)`,
}));

export type StatModifier = "+" | "−" | "";

export type SlotStatSegment = {
  key: StatKey;
  text: string;
  modifier: StatModifier;
};

export type PopulatedRosterSlot = NonNullable<RosterSlot>;
export type SlotUpdater = (update: (slot: PopulatedRosterSlot) => PopulatedRosterSlot) => void;
export type PartySlotClasses = Readonly<Record<string, string>>;

export function getOtherMoveIds(moves: PopulatedRosterSlot["moves"], moveIndex: number) {
  return moves.flatMap((move, index) => (move && index !== moveIndex ? [move.id] : []));
}

export function getOtherSpecies(roster: Roster, slotIndex: number) {
  return roster.flatMap((slot, index) =>
    slot && index !== slotIndex ? [getSpecies(slot.id).baseSpecies] : [],
  );
}

export function getSlotStatTotal(slot: PopulatedRosterSlot): number {
  return editorStats.reduce((sum, [key]) => sum + slot[key], 0);
}

export function applySlotStatChange(
  slot: PopulatedRosterSlot,
  stat: StatKey,
  value: number,
): PopulatedRosterSlot {
  const remaining = maxStatPoints - getSlotStatTotal(slot);
  const nextValue = Math.max(0, Math.min(32, value, slot[stat] + remaining));
  return { ...slot, [stat]: nextValue };
}

export function getUnavailableReferences(slot: PopulatedRosterSlot): string[] {
  const references: [RosterReferenceKind, string][] = [
    ["species", slot.id],
    ["nature", slot.nature],
  ];
  if (slot.ability) {
    references.push(["ability", slot.ability.id]);
  }
  if (slot.item) {
    references.push(["item", slot.item.id]);
  }
  for (const move of slot.moves) {
    if (move) {
      references.push(["move", move.id]);
    }
  }
  return references.flatMap(([kind, id]) =>
    getRosterReference(kind, id) === null ? [`${kind} (${id})`] : [],
  );
}

export function createRosterSlot(id: string): PopulatedRosterSlot {
  return {
    id,
    ability: null,
    moves: [null, null, null, null],
    item: null,
    nature: "hardy",
    nickname: "",
    notes: "",
    gender: getSpecies(id).gender ?? null,
    shiny: false,
    hp: 0,
    atk: 0,
    def: 0,
    spa: 0,
    spd: 0,
    spe: 0,
  };
}

export function applySlotSpeciesChange(
  roster: Roster,
  slotIndex: number,
  id: string | null,
): Roster {
  if (roster[slotIndex]?.id === id) {
    return roster;
  }
  if (id !== null && getOtherSpecies(roster, slotIndex).includes(getSpecies(id).baseSpecies)) {
    return roster;
  }

  const next: Roster = [...roster];
  next[slotIndex] = id === null ? null : createRosterSlot(id);
  return next;
}

export function formatSlotStatSegments(slot: PopulatedRosterSlot): SlotStatSegment[] {
  const nature = getNature(slot.nature);
  const plusStat = nature.exists ? nature.plus : undefined;
  const minusStat = nature.exists ? nature.minus : undefined;

  return slotStatOrder.map(([key, label]) => {
    const value = slot[key];
    let modifier: StatModifier = "";
    if (plusStat === key) {
      modifier = "+";
    } else if (minusStat === key) {
      modifier = "−";
    }
    return {
      key,
      text: `${value} ${label}${modifier}`,
      modifier,
    };
  });
}

export function canChooseGender(species: { exists: boolean; gender?: string }): boolean {
  return species.exists && !species.gender;
}

export function getAppearanceMenuOptions(slot: PopulatedRosterSlot) {
  const speciesExists = getSpecies(slot.id).exists;
  return [
    {
      value: "standard" as const,
      label: "Standard",
      shiny: false,
      sprite: speciesExists
        ? Sprites.getPokemon(slot.id, {
            gen: "gen5",
            shiny: false,
            gender: slot.gender ?? undefined,
          })
        : null,
    },
    {
      value: "shiny" as const,
      label: "Shiny",
      shiny: true,
      sprite: speciesExists
        ? Sprites.getPokemon(slot.id, {
            gen: "gen5",
            shiny: true,
            gender: slot.gender ?? undefined,
          })
        : null,
    },
  ];
}

export function getPartySlotDisplay(slot: PopulatedRosterSlot) {
  const species = getSpecies(slot.id);
  const speciesName = species.exists ? species.name : slot.id;
  const displayName = slot.nickname.trim() || speciesName;

  const sprite = species.exists
    ? Sprites.getPokemon(slot.id, {
        gen: "gen5",
        shiny: slot.shiny,
        gender: slot.gender ?? undefined,
      })
    : null;

  return {
    species,
    speciesName,
    displayName,
    statSegments: formatSlotStatSegments(slot),
    sprite,
  };
}

export type PartySlotDisplay = ReturnType<typeof getPartySlotDisplay>;

export function getGenderBadge(gender: PopulatedRosterSlot["gender"]): string {
  if (gender === "M") {
    return "♂";
  }
  if (gender === "F") {
    return "♀";
  }
  return "—";
}

export function getGenderLabel(gender: PopulatedRosterSlot["gender"]): string {
  if (gender === "M") {
    return "Male";
  }
  if (gender === "F") {
    return "Female";
  }
  return "Unspecified";
}
