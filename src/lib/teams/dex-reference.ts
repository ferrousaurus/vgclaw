import dexData from "#vgclaw/lib/teams/data/dex-gen9.json";
import type { Data } from "@pkmn/sets";

type StatKey = "hp" | "atk" | "def" | "spa" | "spd" | "spe";
type NatureStat = Exclude<StatKey, "hp">;
type Gender = "M" | "F" | "N";

export type StatsTable = Record<StatKey, number>;

export type SpeciesReference = {
  exists: boolean;
  id: string;
  name: string;
  baseSpecies: string;
  baseStats: StatsTable;
  gender?: Gender;
  forme: string;
  battleOnly?: string | string[];
  otherFormes?: string[] | null;
};

export type NamedReference = {
  exists: boolean;
  id: string;
  name: string;
};

export type NatureEntry = {
  id: string;
  name: string;
  plus?: NatureStat;
  minus?: NatureStat;
};

export type NatureReference = NatureEntry & { exists: boolean };

type RawSpecies = {
  id: string;
  name: string;
  baseSpecies: string;
  baseStats: StatsTable;
  gender: string | null;
  forme: string;
  battleOnly: string | string[] | null;
  otherFormes: string[] | null;
};

type RawNature = {
  id: string;
  name: string;
  plus: string | null;
  minus: string | null;
};

type RawNamed = {
  id: string;
  name: string;
};

const aliases = dexData.aliases as Record<string, string>;
const rawSpecies = dexData.species as RawSpecies[];
const rawNatures = dexData.natures as RawNature[];
const rawAbilities = dexData.abilities as RawNamed[];
const rawItems = dexData.items as RawNamed[];
const rawMoves = dexData.moves as RawNamed[];
const rawTypes = dexData.types as RawNamed[];

const natureStats = new Set<string>(["atk", "def", "spa", "spd", "spe"]);

function toID(text: string | null | undefined): string {
  return String(text ?? "")
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, "");
}

function toNatureStat(value: string | null): NatureStat | undefined {
  return value !== null && natureStats.has(value) ? (value as NatureStat) : undefined;
}

function toGender(value: string | null): Gender | undefined {
  return value === "M" || value === "F" || value === "N" ? value : undefined;
}

function buildIndex<T extends { id: string }>(entries: readonly T[]): ReadonlyMap<string, T> {
  return new Map(entries.map((entry) => [entry.id, entry]));
}

function lookupAlias(id: string): string | undefined {
  return Object.hasOwn(aliases, id) ? aliases[id] : undefined;
}

function resolve<T>(table: ReadonlyMap<string, T>, name: string): T | undefined {
  const id = toID(name);
  if (id === "") {
    return undefined;
  }
  const direct = table.get(id);
  if (direct !== undefined) {
    return direct;
  }
  const alias = lookupAlias(id);
  return alias === undefined ? undefined : table.get(toID(alias));
}

function resolveMove(name: string): RawNamed | undefined {
  const id = toID(name);
  if (id === "") {
    return undefined;
  }
  const targetId = toID(lookupAlias(id) ?? id);
  return moveIndex.get(targetId.startsWith("hiddenpower") ? "hiddenpower" : targetId);
}

function resolveItem(name: string): RawNamed | undefined {
  const id = toID(name);
  if (id === "") {
    return undefined;
  }
  const targetId = toID(lookupAlias(id) ?? id);
  return itemIndex.get(targetId) ?? itemIndex.get(`${targetId}berry`);
}

const speciesIndex = buildIndex(rawSpecies);
const abilityIndex = buildIndex(rawAbilities);
const itemIndex = buildIndex(rawItems);
const moveIndex = buildIndex(rawMoves);
const typeIndex = buildIndex(rawTypes);
const natures: readonly NatureEntry[] = rawNatures.map((entry) => ({
  id: entry.id,
  name: entry.name,
  plus: toNatureStat(entry.plus),
  minus: toNatureStat(entry.minus),
}));
const natureIndex = buildIndex(natures);

const missingSpecies: SpeciesReference = {
  exists: false,
  id: "",
  name: "",
  baseSpecies: "",
  baseStats: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
  gender: undefined,
  forme: "",
  battleOnly: undefined,
  otherFormes: undefined,
};

const missingNamed: NamedReference = {
  exists: false,
  id: "",
  name: "",
};

const missingNature: NatureReference = {
  exists: false,
  id: "",
  name: "",
  plus: undefined,
  minus: undefined,
};

export function getSpecies(idOrName: string): SpeciesReference {
  const entry = resolve(speciesIndex, idOrName);
  if (entry === undefined) {
    return missingSpecies;
  }
  return {
    exists: true,
    id: entry.id,
    name: entry.name,
    baseSpecies: entry.baseSpecies,
    baseStats: entry.baseStats,
    gender: toGender(entry.gender),
    forme: entry.forme,
    battleOnly: entry.battleOnly ?? undefined,
    otherFormes: entry.otherFormes ?? undefined,
  };
}

export function getNature(idOrName: string): NatureReference {
  const entry = resolve(natureIndex, idOrName);
  return entry === undefined ? missingNature : { exists: true, ...entry };
}

export function listNatures(): readonly NatureEntry[] {
  return natures;
}

function toNamed(entry: RawNamed | undefined): NamedReference {
  return entry === undefined ? missingNamed : { exists: true, id: entry.id, name: entry.name };
}

export function getAbility(idOrName: string): NamedReference {
  return toNamed(resolve(abilityIndex, idOrName));
}

export function getItem(idOrName: string): NamedReference {
  return toNamed(resolveItem(idOrName));
}

export function getMove(idOrName: string): NamedReference {
  return toNamed(resolveMove(idOrName));
}

export function getType(idOrName: string): NamedReference {
  return toNamed(resolve(typeIndex, idOrName));
}

function toShowdownNamed(entry: NamedReference, name: string): NamedReference {
  if (entry.exists) {
    return entry;
  }
  const id = toID(name);
  return { exists: false, id, name: id };
}

function toShowdownNature(entry: NatureReference, name: string): NatureReference {
  if (entry.exists) {
    return entry;
  }
  const id = toID(name);
  return { exists: false, id, name: id, plus: undefined, minus: undefined };
}

function toShowdownSpecies(entry: SpeciesReference, name: string): SpeciesReference {
  if (entry.exists) {
    return entry;
  }
  const id = toID(name);
  return {
    exists: false,
    id,
    name: id,
    baseSpecies: id,
    baseStats: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
    gender: undefined,
    forme: "",
    battleOnly: undefined,
    otherFormes: undefined,
  };
}

let showdownData: Data | undefined;

export function getShowdownData(): Data {
  showdownData ??= {
    gen: 9,
    abilities: { get: (name) => toShowdownNamed(getAbility(name), name) },
    items: { get: (name) => toShowdownNamed(getItem(name), name) },
    moves: { get: (name) => toShowdownNamed(getMove(name), name) },
    natures: { get: (name) => toShowdownNature(getNature(name), name) },
    species: { get: (name) => toShowdownSpecies(getSpecies(name), name) },
  };
  return showdownData;
}
