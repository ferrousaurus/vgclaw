import assert from "node:assert/strict";
import { test } from "node:test";
import { getPokemonApiId } from "#vgclaw/lib/teams/champions-species.ts";

test("derives PokeAPI slugs from dex names for punctuation-named species", () => {
  const cases: Record<string, string> = {
    mrmime: "mr-mime",
    nidoranf: "nidoran-f",
    nidoranm: "nidoran-m",
    hooh: "ho-oh",
    zygarde10: "zygarde-10",
    typenull: "type-null",
    jangmoo: "jangmo-o",
    hakamoo: "hakamo-o",
    kommoo: "kommo-o",
  };
  for (const [dexId, slug] of Object.entries(cases)) {
    assert.equal(getPokemonApiId(dexId), slug, dexId);
  }
});

test("keeps plain slugs and the Paldean Tauros breed suffix", () => {
  assert.equal(getPokemonApiId("pikachu"), "pikachu");
  assert.equal(getPokemonApiId("flabebe"), "flabebe");
  assert.equal(getPokemonApiId("taurospaldeacombat"), "tauros-paldea-combat-breed");
});
