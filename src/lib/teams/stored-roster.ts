import {
  createDefaultPokeApiResolver,
  parsePokeApiResourceUrl,
  type PokeApiResourceResolver,
} from "#vgclaw/lib/teams/advisor-tools/pokeapi.ts";
import {
  getRosterReference,
  isRosterId,
  type RosterReferenceKind,
} from "#vgclaw/lib/teams/identifiers.ts";
import { rosterSchema, storedRosterSchema, type Roster } from "#vgclaw/lib/teams/roster.ts";

/** Translates legacy saved references before a roster enters the editor. Never writes data. */
export async function normalizeStoredRoster(
  input: unknown,
  resolver: PokeApiResourceResolver = legacyResourceResolver,
): Promise<Roster> {
  const parsed = storedRosterSchema.safeParse(input);
  if (!parsed.success) {
    throw new RosterNormalizationError(
      "This saved team has an invalid roster. It was not changed.",
    );
  }

  const lookups = new Map<string, Promise<string>>();
  const slots = await Promise.all(
    parsed.data.map(async (slot, index) => {
      if (slot === null) {
        return null;
      }
      const resolve = async (kind: RosterReferenceKind, value: string, field: string) => {
        const key = `${kind}:${value}`;
        let lookup = lookups.get(key);
        if (!lookup) {
          lookup = normalizeReference(kind, value, resolver);
          lookups.set(key, lookup);
        }
        try {
          return await lookup;
        } catch (error) {
          throw new RosterNormalizationError(
            `Slot ${index + 1}: unable to resolve the saved ${field}. Its reference data may be unavailable or unsupported. The team was not changed.`,
            { cause: error },
          );
        }
      };

      const [id, nature, ability, item, moves] = await Promise.all([
        resolve("species", slot.id, "species"),
        resolve("nature", slot.nature, "nature"),
        slot.ability ? resolve("ability", slot.ability.id, "ability") : null,
        slot.item ? resolve("item", slot.item.id, "held item") : null,
        Promise.all(
          slot.moves.map((move, moveIndex) =>
            move ? resolve("move", move.id, `move ${moveIndex + 1}`) : null,
          ),
        ),
      ]);
      return {
        ...slot,
        id,
        nature,
        ability: ability === null ? null : { id: ability },
        item: item === null ? null : { id: item },
        moves: moves.map((move) => (move === null ? null : { id: move })),
      };
    }),
  );
  return rosterSchema.parse(slots);
}

// eslint-disable-next-line unicorn/custom-error-definition -- the default error name is the tested contract: stored-roster.test.ts pins { name: "Error" } on this rejection, and the class is a marker for instanceof mapping only.
export class RosterNormalizationError extends Error {}

async function normalizeReference(
  kind: RosterReferenceKind,
  value: string,
  resolver: PokeApiResourceResolver,
): Promise<string> {
  // Availability can change independently of saved state. Keep canonical IDs editable.
  if (isRosterId(value)) {
    return value;
  }

  const parsedUrl = parsePokeApiResourceUrl(value);
  let name = value;
  if (parsedUrl !== null) {
    if (parsedUrl.kind !== kind) {
      throw new Error("Reference kind mismatch.");
    }
    if (/^\d+$/.test(parsedUrl.segment)) {
      const result = await resolver({
        kind: parsedUrl.kind,
        locator: { type: "url", url: parsedUrl.canonicalUrl },
      });
      if (result.status !== "ok" || result.kind !== kind) {
        throw new Error("Reference lookup failed.");
      }
      ({ name } = result);
    } else {
      name = parsedUrl.segment;
    }
  } else if (value.includes(":") || value.includes("/")) {
    throw new Error("Unsupported reference URL.");
  }

  const reference = getRosterReference(kind, name);
  if (reference === null) {
    throw new Error("Unknown saved reference.");
  }
  return reference.id;
}

const legacyResourceResolver = createDefaultPokeApiResolver();
