import type { Roster, RosterSlot } from "#vgclaw/lib/teams/roster.ts";
import { itemsByKey, pokemonByKey } from "#vgclaw/lib/teams/advisor-tools/data.ts";
import {
  createReferenceResolver,
  resolveSpecies,
  type ReferenceResolver,
} from "#vgclaw/lib/teams/advisor-tools/normalization.ts";
import {
  canonicalPokeApiUrl,
  parsePokeApiResourceUrl,
  type PokeApiLookupResult,
  type PokeApiResourceKind,
  type PokeApiResourceResolver,
} from "#vgclaw/lib/teams/advisor-tools/pokeapi.ts";
import { getRosterReference } from "#vgclaw/lib/teams/identifiers.ts";

export function slugifyName(name: string): string {
  return name
    .toLowerCase()
    .replaceAll(/['.]/g, "")
    .replaceAll(/[^a-z0-9]+/g, "-")
    .replaceAll(/^-+|-+$/g, "");
}
export function pokeApiSlugUrl(kind: PokeApiResourceKind, name: string): string {
  return canonicalPokeApiUrl(kind, slugifyName(name));
}
function canonicalReferenceId(
  kind: "ability" | "item" | "move" | "nature" | "species",
  value: string,
): string {
  const parsed = parsePokeApiResourceUrl(value);
  return getRosterReference(kind, parsed?.segment ?? value)?.id ?? value;
}
export function canonicalSlot(slot: NonNullable<RosterSlot>): NonNullable<RosterSlot> {
  return {
    ...slot,
    id: canonicalReferenceId("species", slot.id),
    ability: slot.ability ? { id: canonicalReferenceId("ability", slot.ability.id) } : null,
    item: slot.item ? { id: canonicalReferenceId("item", slot.item.id) } : null,
    moves: slot.moves.map((move) =>
      move ? { id: canonicalReferenceId("move", move.id) } : null,
    ) as NonNullable<RosterSlot>["moves"],
    nature: canonicalReferenceId("nature", slot.nature),
  };
}
const numericNames: Record<PokeApiResourceKind, Record<string, string>> = {
  move: {
    "182": "protect",
    "188": "sludge-bomb",
    "202": "giga-drain",
    "79": "sleep-powder",
    "252": "fake-out",
    "366": "tailwind",
  },
  ability: {
    "65": "overgrow",
    "34": "chlorophyll",
    "22": "intimidate",
    "26": "levitate",
    "47": "thick-fat",
    "158": "prankster",
  },
  item: {
    "211": "leftovers",
    "135": "sitrus-berry",
    "659": "venusaurite",
    "275": "focus-sash",
  },
};
const slugIds: Record<PokeApiResourceKind, Record<string, number>> = {
  move: {
    protect: 182,
    "sludge-bomb": 188,
    "giga-drain": 202,
    "sleep-powder": 79,
    "fake-out": 252,
    tailwind: 366,
    "trick-room": 433,
    "close-combat": 370,
    "will-o-wisp": 261,
  },
  ability: {
    overgrow: 65,
    chlorophyll: 34,
    intimidate: 22,
    levitate: 26,
    "thick-fat": 47,
    prankster: 158,
    "snow-warning": 117,
  },
  item: {
    leftovers: 211,
    "sitrus-berry": 135,
    venusaurite: 659,
    "choice-scarf": 287,
    "focus-sash": 275,
  },
};
function stableHash(value: string): number {
  let hash = 0;
  for (const char of value) {
    // The hash is defined over UTF-16 code units, matching the production
    // teamSnapshotId hash; codePointAt would change the generated fake ids.
    // eslint-disable-next-line unicorn/prefer-code-point
    hash = (hash * 31 + char.charCodeAt(0)) % 1_000_000;
  }
  return hash + 10_000;
}
export function createFakePokeApiResolver(): PokeApiResourceResolver {
  // async is deliberate: the PokeApiResourceResolver contract requires a
  // Promise-returning resolver, and this fake's branches all return
  // synchronously, so async is the cheapest conformance.
  // eslint-disable-next-line require-await
  return async (request): Promise<PokeApiLookupResult> => {
    if (request.locator.type === "url") {
      const parsed = parsePokeApiResourceUrl(request.locator.url);
      if (parsed === null || parsed.kind !== request.kind) {
        return { status: "invalid", reason: "unsupported_pokeapi_url" };
      }
      const { segment } = parsed;
      if (/^\d+$/.test(segment)) {
        const name = numericNames[request.kind][segment];
        if (name === undefined) {
          return { status: "not_found" };
        }
        return {
          status: "ok",
          kind: request.kind,
          name,
          id: Number(segment),
          canonicalUrl: canonicalPokeApiUrl(request.kind, segment),
        };
      }
      const id = slugIds[request.kind][segment] ?? stableHash(`${request.kind}:${segment}`);
      return {
        status: "ok",
        kind: request.kind,
        name: segment,
        id,
        canonicalUrl: canonicalPokeApiUrl(request.kind, id),
      };
    }
    const { slug } = request.locator;
    const id = slugIds[request.kind][slug] ?? stableHash(`${request.kind}:${slug}`);
    return {
      status: "ok",
      kind: request.kind,
      name: slug,
      id,
      canonicalUrl: canonicalPokeApiUrl(request.kind, id),
    };
  };
}
export function createFakeResolver(): ReferenceResolver {
  return createReferenceResolver(createFakePokeApiResolver());
}
function defaultItemName(item: string | null | undefined): string | null {
  if (item === undefined) {
    return itemsByKey["Sitrus Berry"] ? "Sitrus Berry" : null;
  }
  return item;
}

export function makeSlot(
  speciesName: string,
  options: {
    ability?: string | null;
    item?: string | null;
    moves?: (string | null)[];
    nature?: string;
    points?: Partial<Record<"hp" | "atk" | "def" | "spa" | "spd" | "spe", number>>;
  } = {},
): NonNullable<RosterSlot> {
  const species = resolveSpecies(speciesName);
  if (species.status !== "ok") {
    throw new Error(`Test helper species not in snapshot: ${speciesName}`);
  }
  const entry = pokemonByKey[species.assetKey];
  const ability = options.ability === undefined ? entry.abilities[0] : options.ability;
  const item = defaultItemName(options.item);
  const moveNames = options.moves ?? entry.moves.slice(0, 4);
  const padded: (string | null)[] = [...moveNames];
  while (padded.length < 4) {
    padded.push(null);
  }
  const points = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0, ...options.points };
  return {
    id: species.dexId,
    ability: ability === null ? null : { id: pokeApiSlugUrl("ability", ability) },
    moves: [
      padded[0] === null ? null : { id: pokeApiSlugUrl("move", padded[0]) },
      padded[1] === null ? null : { id: pokeApiSlugUrl("move", padded[1]) },
      padded[2] === null ? null : { id: pokeApiSlugUrl("move", padded[2]) },
      padded[3] === null ? null : { id: pokeApiSlugUrl("move", padded[3]) },
    ],
    item: item === null ? null : { id: pokeApiSlugUrl("item", item) },
    nature: options.nature ?? "hardy",
    nickname: "",
    gender: null,
    shiny: false,
    ...points,
  };
}
export function makeRoster(slots: (NonNullable<RosterSlot> | null)[]): Roster {
  const filled = [...slots];
  while (filled.length < 6) {
    filled.push(null);
  }
  return [
    filled[0] ?? null,
    filled[1] ?? null,
    filled[2] ?? null,
    filled[3] ?? null,
    filled[4] ?? null,
    filled[5] ?? null,
  ];
}
export function sampleHtmlPage(): string {
  return `<!DOCTYPE html><html><body>
  <div class="home-landing" data-home-sorted="usage" data-format="gen9championsvgc2026regmd">
    <div class="home-kicker">Reg M-D &#xB7; Updated Dec 14, 2026 &#xB7; 45,254 games</div>
    <a class="home-card" href="/pokedex/gen9championsvgc2026regmd/Rillaboom" data-usage="53.0" data-win="50.0" data-brought="65.1" data-leads="39.9" data-tier="S" data-types="grass " data-new="" data-search="rillaboom grass grassy surge">
      <span class="home-row-rank">1</span><span class="home-row-name"><span class="home-card-name">Rillaboom</span></span>
    </a>
    <a class="home-card" href="/pokedex/gen9championsvgc2026regmd/Sneasler" data-usage="39.0" data-win="50.7" data-brought="69.2" data-leads="49.6" data-tier="S" data-types="fighting poison " data-new="" data-search="sneasler">
      <span class="home-row-rank">2</span><span class="home-row-name"><span class="home-card-name">Sneasler</span></span>
    </a>
    <a class="home-card" href="/pokedex/gen9championsvgc2026regmd/Heatran" data-usage="31.7" data-win="50.3" data-brought="69.7" data-leads="38.8" data-tier="S" data-types="fire steel " data-new="1" data-search="heatran">
      <span class="home-row-rank">3</span><span class="home-row-name"><span class="home-card-name">Heatran</span></span>
    </a>
  </div></body></html>`;
}
