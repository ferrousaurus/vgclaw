import assert from "node:assert/strict";
import { test } from "node:test";
import type { UIMessage } from "@tanstack/ai";

// storage.ts imports the db client, which reads DATABASE_URL through varlock's
// ENV at import time. Under tsx there is no Vite plugin, so seed a minimal
// pre-resolved varlock env blob the way client.test.ts does.
const dummyDatabaseUrl = "postgres://user:password@127.0.0.1:5999/vgclaw";
process.env.DATABASE_URL = dummyDatabaseUrl;
process.env.__VARLOCK_ENV = JSON.stringify({
  config: { DATABASE_URL: { value: dummyDatabaseUrl } },
  settings: {},
});

const { default: db } = await import("#vgclaw/lib/db/client.ts");
const { saveOwnedTeamChat } = await import("#vgclaw/lib/chats/storage.ts");

type QueryCall = { text: string; values: unknown[] };

test("a conflicting revision returns null from one CAS UPDATE", async () => {
  const calls: QueryCall[] = [];
  const client = db.$client as unknown as {
    query: (config: { text: string }, values?: unknown[]) => Promise<{ rows: unknown[] }>;
  };
  const originalQuery = client.query;
  // eslint-disable-next-line eslint/require-await -- query stub must return a Promise<{ rows }>
  client.query = async (config, values = []) => {
    calls.push({ text: config.text, values });
    return { rows: [] };
  };

  try {
    const messages: UIMessage[] = [
      {
        id: "question",
        role: "user",
        parts: [{ type: "text", content: "Review this team" }],
      },
    ];
    const result = await saveOwnedTeamChat(
      "user-1",
      "11111111-1111-4111-8111-111111111111",
      "22222222-2222-4222-8222-222222222222",
      messages,
      3,
    );

    assert.equal(result, null);
    assert.equal(calls.length, 1);
    const [{ text, values }] = calls;
    assert.match(text, /^update "team_chat" set /);
    assert.match(text, /"revision" = \$/);
    assert.match(text, /where .*"team_chat"\."revision" = \$/);
    assert.match(text, /exists \(select .*from "team" inner join "user" .*"user"\."approved" = \$/);
    assert.ok(values.includes(3));
    assert.ok(values.includes(4));
  } finally {
    client.query = originalQuery;
  }
});
