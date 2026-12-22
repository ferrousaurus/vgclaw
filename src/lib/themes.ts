import type { MantineColorsTuple } from "@mantine/core";

export const THEME_IDS = ["emerald", "red-blue"] as const;

export type ThemeId = (typeof THEME_IDS)[number];

export const DEFAULT_THEME_ID: ThemeId = "emerald";

export const THEME_COOKIE_NAME = "vgclaw_theme";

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
    description:
      "Near-white paper, hard slate menu frames, stepped turquoise dialogue bands, and a selection-red cursor.",
    fontFamily: '"Pokemon Emerald", system-ui, sans-serif',
    mantineColors: [
      "#ecf8f0",
      "#d0f0d8",
      "#a8e8b8",
      "#78d890",
      "#48c868",
      "#18c848",
      "#20b840",
      "#00a838",
      "#007828",
      "#004818",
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
] as const;

export const isThemeId = (value: unknown): value is ThemeId =>
  typeof value === "string" && (THEME_IDS as readonly string[]).includes(value);

export const parseThemeId = (value: unknown): ThemeId =>
  isThemeId(value) ? value : DEFAULT_THEME_ID;

export const getThemeDefinition = (id: ThemeId): ThemeDefinition =>
  themes.find((theme) => theme.id === id) ?? themes[0];
