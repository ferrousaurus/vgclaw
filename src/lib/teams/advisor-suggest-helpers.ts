import type { AdvisorContext } from "#vgclaw/lib/teams/advisor-context.ts";
import type { SuggestionGroup, SuggestionGroupV2 } from "#vgclaw/lib/teams/advisor-suggest.ts";
import type { Roster, RosterSlot } from "#vgclaw/lib/teams/roster.ts";

type SlotOverrides = {
  moves?: (string | null)[];
  ability?: string | null;
  item?: string | null;
  nature?: string;
  nickname?: string;
  notes?: string;
  points?: Partial<Record<"hp" | "atk" | "def" | "spa" | "spd" | "spe", number>>;
};

export function makeSlot(id: string, overrides: SlotOverrides = {}): NonNullable<RosterSlot> {
  const moves = overrides.moves ?? [null, null, null, null];
  const [firstMove = null, secondMove = null, thirdMove = null, fourthMove = null] = moves;
  const ability = overrides.ability ?? null;
  const item = overrides.item ?? null;
  const points = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0, ...overrides.points };
  return {
    id,
    ability: ability === null ? null : { id: ability },
    moves: [
      firstMove === null ? null : { id: firstMove },
      secondMove === null ? null : { id: secondMove },
      thirdMove === null ? null : { id: thirdMove },
      fourthMove === null ? null : { id: fourthMove },
    ],
    item: item === null ? null : { id: item },
    nature: overrides.nature ?? "hardy",
    nickname: overrides.nickname ?? "",
    ...(overrides.notes === undefined ? {} : { notes: overrides.notes }),
    gender: "M",
    shiny: false,
    ...points,
  };
}

export function makeRoster(slots: (NonNullable<RosterSlot> | null)[]): Roster {
  return [
    slots[0] ?? null,
    slots[1] ?? null,
    slots[2] ?? null,
    slots[3] ?? null,
    slots[4] ?? null,
    slots[5] ?? null,
  ];
}

export function contextOf(
  roster: Roster,
  battleFormat: "doubles" | "singles" = "doubles",
): AdvisorContext {
  return { battleFormat, roster };
}

// --- Fixtures modeled on the advisor's example suggestions ---------------------

/** "Replace Sableye's Quash with Encore." */
export const sableyeMoves = ["quash", "knockoff", "recover", "willowisp"] as const;

export function quashToEncoreGroup(): SuggestionGroupV2 {
  return {
    version: 2,
    status: "ready",
    slot: 1,
    base: {
      battleFormat: "doubles",
      roster: makeRoster([
        makeSlot("sableye", { moves: [...sableyeMoves] }),
        makeSlot("incineroar"),
      ]),
    },
    options: [
      {
        label: "Replace Sableye's Quash with Encore.",
        effects: [{ field: "moves[1]", before: { id: "quash" }, after: { id: "encore" } }],
        slotReset: false,
        afterSlot: makeSlot("sableye", { moves: ["encore", "knockoff", "recover", "willowisp"] }),
        changes: ["Set Move 1 to Encore."],
        warnings: [],
      },
    ],
  };
}

/** "Replace Volcarona with Mousehold." (species replacement resets the slot) */
export function volcaronaToMouseholdGroup(): SuggestionGroupV2 {
  return {
    version: 2,
    status: "ready",
    slot: 1,
    base: {
      battleFormat: "doubles",
      roster: makeRoster([
        makeSlot("volcarona", {
          moves: ["fireblast", "bugbuzz", "protect", "quiverdance"],
          nickname: "Moth",
          notes: "Save for late game.",
        }),
      ]),
    },
    options: [
      {
        label: "Replace Volcarona with Mousehold.",
        effects: [
          { field: "species", before: "volcarona", after: "mousehold" },
          { field: "moves[1]", before: null, after: { id: "encore" } },
          { field: "moves[2]", before: null, after: { id: "protect" } },
        ],
        slotReset: true,
        afterSlot: makeSlot("mousehold", { moves: ["encore", "protect", null, null] }),
        changes: ["Replace Volcarona with Mousehold and reset unpatched slot fields."],
        warnings: [],
      },
    ],
  };
}

/** "Lower Feraligatr's Attack Stat Points from 32 to 26." */
export function feraligatrPointsGroup(): SuggestionGroupV2 {
  const moves = ["protect", "liquidation", "icepunch", "crunch"] as const;
  return {
    version: 2,
    status: "ready",
    slot: 2,
    base: {
      battleFormat: "doubles",
      roster: makeRoster([
        makeSlot("incineroar"),
        makeSlot("feraligatr", { moves: [...moves], points: { atk: 32 } }),
      ]),
    },
    options: [
      {
        label: "Lower Feraligatr's Attack Stat Points from 32 to 26.",
        effects: [{ field: "points.atk", before: 32, after: 26 }],
        slotReset: false,
        afterSlot: makeSlot("feraligatr", { moves: [...moves], points: { atk: 26 } }),
        changes: ["Set stat points: atk 26."],
        warnings: [],
      },
    ],
  };
}

export function v1Group(): SuggestionGroup {
  return {
    version: 1,
    status: "ready",
    slot: 1,
    base: {
      battleFormat: "doubles",
      roster: makeRoster([makeSlot("feraligatr"), makeSlot("incineroar")]),
    },
    options: [
      {
        label: "Use a physical attacking moveset",
        afterSlot: makeSlot("feraligatr", {
          moves: ["protect", "liquidation", "icepunch", "crunch"],
        }),
        changes: ["Replace all four moves."],
        warnings: [],
      },
    ],
  };
}
