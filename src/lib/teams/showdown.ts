import {
  getAbility,
  getItem,
  getMove,
  getNature,
  getShowdownData,
  getSpecies,
  getType,
} from "#vgclaw/lib/teams/dex-reference.ts";
import { Team, Teams, type PokemonSet } from "@pkmn/sets";
import {
  maxStatPoints,
  rosterSchema,
  type Roster,
  type RosterSlot,
} from "#vgclaw/lib/teams/roster.ts";

/**
 * Formats populated roster slots as Pokemon Showdown set text with @pkmn/sets.
 *
 * Null slots are omitted, so populated slots appear in roster order with no gaps.
 * EV points become level-50 EV values (0 -> 0, n > 0 -> 8n - 4). Zero-EV stats are omitted
 * by @pkmn/sets because Showdown treats missing EVs as zero.
 * Throws an Error for invalid roster shape or values, unknown species, ability, item, move,
 * or nature IDs, duplicate base species or move IDs, or stat points above 66.
 */
export function exportRoster(roster: Roster): string {
  if (!Array.isArray(roster) || roster.length !== 6) {
    const shape = Array.isArray(roster) ? `${roster.length} slots` : typeof roster;
    throw new Error(`Roster must have 6 slots; got ${shape}.`);
  }
  const parsed = rosterSchema.safeParse(roster);
  if (!parsed.success) {
    const [issue] = parsed.error.issues;
    const path = issue && issue.path.length > 0 ? issue.path.map(String).join(".") : "roster";
    throw new Error(`Invalid roster at ${path}: ${issue?.message ?? "invalid value"}.`);
  }
  const seenBaseSpecies = new Set<string>();
  const sets: Partial<PokemonSet>[] = [];
  parsed.data.forEach((slot, index) => {
    if (slot !== null) {
      sets.push(exportSlot(slot, index + 1, seenBaseSpecies));
    }
  });
  const data = getShowdownData();
  return new Team<Partial<PokemonSet>>(sets, data).export(data);
}

/**
 * Parses Pokemon Showdown set text into a roster with @pkmn/sets.
 *
 * Accepts CRLF or LF line endings and one optional `=== ... ===` team header. Sets fill
 * roster slots in order; missing values default to null, false, zero stat points, and the
 * editor's neutral Hardy nature. Genderless species default to gender N.
 *
 * Tera Type, IVs, Level, Happiness, Friendship, Pokeball, Gigantamax, Dynamax Level, and
 * Hidden Power metadata are ignored because Roster cannot store them. The parser validates
 * Tera Type, IVs, Level, Happiness, Pokeball, and Dynamax Level values when @pkmn/sets parses
 * them. Callers must tell users that unrepresented metadata is not retained before importing.
 *
 * EVs are converted to stat points with Math.floor((ev + 4) / 8), so values not of the form
 * 8n - 4 round down and export shows the rounded value (for example, 248 becomes 31 stat
 * points and exports as 244).
 *
 * Throws an Error for malformed text, multiple teams, more than 6 sets, more than 4 moves,
 * duplicate base species or move IDs, unknown species, items, abilities, moves, or natures,
 * invalid parsed metadata, nicknames over 12 characters, EV values over 252, or stat points
 * above 66.
 */
export function importRoster(text: string): Roster {
  if (typeof text !== "string") {
    throw new TypeError(`Showdown text must be a string; got ${typeof text}.`);
  }
  const normalized = text.replaceAll(/\r\n?/g, "\n");
  // @pkmn/sets treats a single line as packed team data; extra newlines force set text parsing.
  const teams = Teams.importTeams(`${normalized}\n\n`, getShowdownData());
  if (teams.length > 1) {
    throw new Error(`Showdown text contains ${teams.length} teams; only one team is allowed.`);
  }
  const [team] = teams;
  if (team === undefined) {
    if (normalized.trim() === "") {
      return [null, null, null, null, null, null];
    }
    throw new Error("Showdown text could not be parsed as a team.");
  }
  if (team.team.length > 6) {
    throw new Error(`Team has ${team.team.length} sets; maximum is 6.`);
  }
  const seenBaseSpecies = new Set<string>();
  const slots: RosterSlot[] = team.team.map((set, index) =>
    importSet(set, index + 1, seenBaseSpecies),
  );
  const parsed = rosterSchema.safeParse([
    slots[0] ?? null,
    slots[1] ?? null,
    slots[2] ?? null,
    slots[3] ?? null,
    slots[4] ?? null,
    slots[5] ?? null,
  ]);
  if (!parsed.success) {
    const [issue] = parsed.error.issues;
    const path = issue && issue.path.length > 0 ? issue.path.map(String).join(".") : "roster";
    throw new Error(`Invalid imported roster at ${path}: ${issue?.message ?? "invalid value"}.`);
  }
  return parsed.data;
}

type PopulatedSlot = NonNullable<RosterSlot>;
type StatKey = (typeof statKeys)[number];

const statKeys = ["hp", "atk", "def", "spa", "spd", "spe"] as const;
const statLabels: Record<StatKey, string> = {
  hp: "HP",
  atk: "Atk",
  def: "Def",
  spa: "SpA",
  spd: "SpD",
  spe: "Spe",
};

function exportSlot(
  slot: PopulatedSlot,
  slotNumber: number,
  seenBaseSpecies: Set<string>,
): Partial<PokemonSet> {
  const species = getSpecies(slot.id);
  if (!species.exists) {
    throw new Error(`Slot ${slotNumber}: unknown species ${quote(slot.id)}.`);
  }
  const baseKey = baseSpeciesId(species);
  if (seenBaseSpecies.has(baseKey)) {
    const baseName = species.baseSpecies ?? species.name;
    throw new Error(
      `Slot ${slotNumber}: duplicate base species ${quote(baseName)}; only one of each base species is allowed.`,
    );
  }
  seenBaseSpecies.add(baseKey);

  if (/[\r\n]/.test(slot.nickname)) {
    throw new Error(`Slot ${slotNumber}: nickname must not contain a line break.`);
  }
  const nature = getNature(slot.nature);
  if (!nature.exists) {
    throw new Error(`Slot ${slotNumber}: unknown nature ${quote(slot.nature)}.`);
  }

  let abilityName = "";
  if (slot.ability !== null) {
    const ability = getAbility(slot.ability.id);
    if (!ability.exists) {
      throw new Error(`Slot ${slotNumber}: unknown ability ${quote(slot.ability.id)}.`);
    }
    abilityName = ability.name;
  }
  let itemName = "";
  if (slot.item !== null) {
    const item = getItem(slot.item.id);
    if (!item.exists) {
      throw new Error(`Slot ${slotNumber}: unknown item ${quote(slot.item.id)}.`);
    }
    itemName = item.name;
  }

  const seenMoveIds = new Set<string>();
  const moves: string[] = [];
  for (const moveSlot of slot.moves) {
    if (moveSlot === null) {
      continue;
    }
    const move = getMove(moveSlot.id);
    if (!move.exists) {
      throw new Error(`Slot ${slotNumber}: unknown move ${quote(moveSlot.id)}.`);
    }
    if (seenMoveIds.has(move.id)) {
      throw new Error(`Slot ${slotNumber}: duplicate move ${quote(move.name)}.`);
    }
    seenMoveIds.add(move.id);
    moves.push(move.name);
  }

  const evs = {
    hp: pointsToEv(slot.hp),
    atk: pointsToEv(slot.atk),
    def: pointsToEv(slot.def),
    spa: pointsToEv(slot.spa),
    spd: pointsToEv(slot.spd),
    spe: pointsToEv(slot.spe),
  };
  const gender = slot.gender === "M" || slot.gender === "F" ? slot.gender : "";
  return {
    name: slot.nickname,
    species: species.name,
    item: itemName,
    ability: abilityName,
    moves,
    nature: nature.name,
    gender,
    evs,
    ...(slot.shiny ? { shiny: true } : {}),
  };
}

function importAbility(set: Partial<PokemonSet>, setNumber: number): { id: string } | null {
  const abilityName = typeof set.ability === "string" ? set.ability.trim() : "";
  if (abilityName === "") {
    return null;
  }
  const entry = getAbility(abilityName);
  if (!entry.exists) {
    throw new Error(`Set ${setNumber}: unknown ability ${quote(abilityName)}.`);
  }
  return { id: entry.id };
}

function importItem(set: Partial<PokemonSet>, setNumber: number): { id: string } | null {
  const itemName = typeof set.item === "string" ? set.item.trim() : "";
  if (itemName === "") {
    return null;
  }
  const entry = getItem(itemName);
  if (!entry.exists) {
    throw new Error(`Set ${setNumber}: unknown item ${quote(itemName)}.`);
  }
  return { id: entry.id };
}

function importNatureId(set: Partial<PokemonSet>, setNumber: number): string {
  const natureName = typeof set.nature === "string" ? set.nature.trim() : "";
  const effectiveNatureName = natureName === "" ? "hardy" : natureName;
  const nature = getNature(effectiveNatureName);
  if (!nature.exists) {
    throw new Error(`Set ${setNumber}: unknown nature ${quote(effectiveNatureName)}.`);
  }
  return nature.id;
}

function importMoveIds(set: Partial<PokemonSet>, setNumber: number): { id: string }[] {
  const rawMoves = set.moves ?? [];
  if (rawMoves.length > 4) {
    throw new Error(`Set ${setNumber} has ${rawMoves.length} moves; maximum is 4.`);
  }
  const seenMoveIds = new Set<string>();
  const moves: { id: string }[] = [];
  for (const rawMove of rawMoves) {
    const moveName = typeof rawMove === "string" ? rawMove.trim() : "";
    const move = getMove(moveName);
    if (!move.exists) {
      throw new Error(`Set ${setNumber}: unknown move ${quote(moveName)}.`);
    }
    if (seenMoveIds.has(move.id)) {
      throw new Error(`Set ${setNumber}: duplicate move ${quote(move.name)}.`);
    }
    seenMoveIds.add(move.id);
    moves.push({ id: move.id });
  }
  return moves;
}

function importSet(
  set: Partial<PokemonSet>,
  setNumber: number,
  seenBaseSpecies: Set<string>,
): PopulatedSlot {
  const speciesName = typeof set.species === "string" ? set.species.trim() : "";
  const species = getSpecies(speciesName);
  if (!species.exists) {
    throw new Error(`Set ${setNumber}: unknown species ${quote(speciesName)}.`);
  }
  const baseKey = baseSpeciesId(species);
  if (seenBaseSpecies.has(baseKey)) {
    const baseName = species.baseSpecies ?? species.name;
    throw new Error(
      `Set ${setNumber}: duplicate base species ${quote(baseName)}; only one of each base species is allowed.`,
    );
  }
  seenBaseSpecies.add(baseKey);

  const nickname = typeof set.name === "string" ? set.name.trim() : "";
  if (nickname.length > 12) {
    throw new Error(`Set ${setNumber}: nickname has ${nickname.length} characters; maximum is 12.`);
  }

  const ability = importAbility(set, setNumber);
  const item = importItem(set, setNumber);
  const natureId = importNatureId(set, setNumber);
  const moves = importMoveIds(set, setNumber);

  const statPoints = importStatPoints(set, setNumber);
  validateIgnoredMetadata(set, setNumber);

  const parsedGender = normalizeGender(set.gender);
  const gender = parsedGender ?? normalizeGender(species.gender) ?? null;
  return {
    id: species.id,
    ability,
    moves: [moves[0] ?? null, moves[1] ?? null, moves[2] ?? null, moves[3] ?? null],
    item,
    nature: natureId,
    nickname,
    gender,
    shiny: Boolean(set.shiny),
    hp: statPoints.hp,
    atk: statPoints.atk,
    def: statPoints.def,
    spa: statPoints.spa,
    spd: statPoints.spd,
    spe: statPoints.spe,
  };
}

function importStatPoints(set: Partial<PokemonSet>, setNumber: number): Record<StatKey, number> {
  const points: Record<StatKey, number> = {
    hp: 0,
    atk: 0,
    def: 0,
    spa: 0,
    spd: 0,
    spe: 0,
  };
  let totalPoints = 0;
  for (const key of statKeys) {
    const rawEv = set.evs?.[key];
    if (rawEv === undefined) {
      continue;
    }
    if (typeof rawEv !== "number" || !Number.isInteger(rawEv) || rawEv < 0 || rawEv > 252) {
      throw new Error(
        `Set ${setNumber}: EVs for ${statLabels[key]} must be an integer from 0 to 252; got ${String(rawEv)}.`,
      );
    }
    const statPoints = evToPoints(rawEv);
    points[key] = statPoints;
    totalPoints += statPoints;
  }
  if (totalPoints > maxStatPoints) {
    throw new Error(
      `Set ${setNumber}: EV values total ${totalPoints} stat points; maximum is ${maxStatPoints}.`,
    );
  }
  return points;
}

function validateIgnoredMetadata(set: Partial<PokemonSet>, setNumber: number): void {
  if (set.ivs !== undefined) {
    for (const key of statKeys) {
      const rawIv = set.ivs[key];
      if (rawIv === undefined) {
        continue;
      }
      if (typeof rawIv !== "number" || !Number.isInteger(rawIv) || rawIv < 0 || rawIv > 31) {
        throw new Error(
          `Set ${setNumber}: IVs for ${statLabels[key]} must be an integer from 0 to 31; got ${String(rawIv)}.`,
        );
      }
    }
  }
  if (set.level !== undefined) {
    assertWholeNumber(set.level, 1, 100, "Level", setNumber);
  }
  if (set.happiness !== undefined) {
    assertWholeNumber(set.happiness, 0, 255, "Happiness", setNumber);
  }
  if (set.dynamaxLevel !== undefined) {
    assertWholeNumber(set.dynamaxLevel, 0, 10, "Dynamax Level", setNumber);
  }
  if (typeof set.teraType === "string" && set.teraType.trim() !== "") {
    const teraType = set.teraType.trim();
    if (!getType(teraType).exists) {
      throw new Error(`Set ${setNumber}: unknown Tera Type ${quote(teraType)}.`);
    }
  }
  if (typeof set.pokeball === "string" && set.pokeball.trim() !== "") {
    const pokeball = set.pokeball.trim();
    if (!getItem(pokeball).exists) {
      throw new Error(`Set ${setNumber}: unknown Pokeball ${quote(pokeball)}.`);
    }
  }
}

function assertWholeNumber(
  value: number,
  min: number,
  max: number,
  label: string,
  setNumber: number,
): void {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(
      `Set ${setNumber}: ${label} must be an integer from ${min} to ${max}; got ${String(value)}.`,
    );
  }
}

function normalizeGender(value: string | undefined): "M" | "F" | "N" | null {
  return value === "M" || value === "F" || value === "N" ? value : null;
}

function baseSpeciesId(species: { baseSpecies?: string; name: string; id: string }): string {
  const baseName = species.baseSpecies ?? species.name;
  const base = getSpecies(baseName);
  return base.exists ? base.id : species.id;
}

function pointsToEv(points: number): number {
  return points === 0 ? 0 : 8 * points - 4;
}

function evToPoints(ev: number): number {
  return Math.floor((ev + 4) / 8);
}

function quote(value: string): string {
  const shortened = value.length > 80 ? `${value.slice(0, 80)}…` : value;
  return JSON.stringify(shortened);
}
