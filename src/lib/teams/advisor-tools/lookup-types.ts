export type LookupKind = "species" | "move" | "ability" | "item";
export type MoveCategoryFilter = "Physical" | "Special" | "Status";
export type LookupBattleDataInput = {
  query?: string;
  kind?: LookupKind;
  regulation?: string;
  types?: string[];
  category?: MoveCategoryFilter;
  learnsMove?: string;
  ability?: string;
  limit?: number;
};
export type GetTypeMatchupsInput = {
  species?: string;
  types?: string[];
  moves?: string[];
  ability?: string;
};
export type SearchFilter = { input: string; canonicalName: string } | null;
