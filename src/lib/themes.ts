import type { MantineColorsTuple } from "@mantine/core";

export const THEME_IDS = ["emerald", "red-blue", "black-white", "champions"] as const;

export type ThemeId = (typeof THEME_IDS)[number];

export const DEFAULT_THEME_ID: ThemeId = "emerald";

export type ThemeDefinition = {
  id: ThemeId;
  label: string;
  subtitle: string;
  description: string;
  fontFamily: string;
  mantineColors: MantineColorsTuple;
};

export const themes: readonly ThemeDefinition[] = [
  {
    id: "emerald",
    label: "Pokémon Emerald",
    subtitle: "HOENN · GBA",
    description: "Deep forest greens, beveled pixel frames, and warm gold accents.",
    fontFamily: '"Pokemon Emerald", system-ui, sans-serif',
    mantineColors: [
      "#eaf2e2",
      "#d5e6d8",
      "#a8c89c",
      "#78c8b8",
      "#48a468",
      "#277240",
      "#2c5c44",
      "#244c38",
      "#1c3d2d",
      "#102018",
    ],
  },
  {
    id: "red-blue",
    label: "Pokémon Red & Blue",
    subtitle: "KANTO · GAME BOY",
    description: "Crisp monochrome paper, flat double-ruled frames, and zero bevels.",
    fontFamily: '"Silkscreen", "Pokemon Emerald", system-ui, sans-serif',
    mantineColors: [
      "#f8f8f8",
      "#ecece8",
      "#d8d8d0",
      "#b8b8b0",
      "#888880",
      "#585850",
      "#383834",
      "#242420",
      "#181818",
      "#101010",
    ],
  },
  {
    id: "black-white",
    label: "Pokémon Black & White",
    subtitle: "UNOVA · NINTENDO DS",
    description:
      "Stark obsidian and chalk duality, crisp metallic bevels, and monochrome contrast.",
    fontFamily: '"Pokemon Emerald", "Silkscreen", system-ui, sans-serif',
    mantineColors: [
      "#f5f6f8",
      "#e5e7ec",
      "#cfd4dc",
      "#aeb6c4",
      "#7e8694",
      "#555c68",
      "#383d48",
      "#22252c",
      "#16181d",
      "#0d0e12",
    ],
  },
  {
    id: "champions",
    label: "Pokémon Champions",
    subtitle: "FRONTIER CITY · ARENA",
    description: "Royal indigo stadium panels, electric cyan ring lights, and championship gold.",
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    mantineColors: [
      "#f4f6fc",
      "#e2e6f5",
      "#c5cde8",
      "#9aa6d4",
      "#7c74e0",
      "#5c58b9",
      "#4c43b3",
      "#2e2878",
      "#1e1c4a",
      "#14132b",
    ],
  },
] as const;

export function isThemeId(value: unknown): value is ThemeId {
  return typeof value === "string" && (THEME_IDS as readonly string[]).includes(value);
}

export function parseThemeId(value: unknown): ThemeId {
  return isThemeId(value) ? value : DEFAULT_THEME_ID;
}

export function getThemeDefinition(id: ThemeId): ThemeDefinition {
  return themes.find((theme) => theme.id === id) ?? themes[0];
}
