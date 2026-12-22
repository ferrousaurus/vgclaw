import assert from "node:assert/strict";
import { test } from "node:test";
import { queryKeys } from "#vgclaw/lib/query-keys.ts";
import type { ThemeId } from "#vgclaw/lib/themes.ts";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";

// ThemeProvider imports the theme server functions, which pull in the auth and
// database clients. They read varlock's ENV at import time, and under tsx
// there is no Vite plugin, so seed a minimal pre-resolved varlock env blob the
// way storage.test.ts and client.test.ts do.
const dummyDatabaseUrl = "postgres://user:password@127.0.0.1:5999/vgclaw";
process.env.DATABASE_URL = dummyDatabaseUrl;
process.env.__VARLOCK_ENV = JSON.stringify({
  config: {
    DATABASE_URL: { value: dummyDatabaseUrl },
    BETTER_AUTH_URL: { value: "http://localhost:5173" },
    BETTER_AUTH_SECRET: { value: "test-secret-value-for-theme-provider-suite" },
    DISCORD_CLIENT_ID: { value: "test-discord-client-id" },
    DISCORD_CLIENT_SECRET: { value: "test-discord-client-secret" },
  },
  settings: {},
});

const { default: ThemeProvider, useTheme } =
  await import("#vgclaw/components/utils/ThemeProvider.tsx");

function createClient() {
  return new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false, retryOnMount: false } },
  });
}

function ThemeProbe() {
  const { theme } = useTheme();
  return <output>{theme}</output>;
}

function renderTheme(client: QueryClient, initialTheme?: ThemeId) {
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <ThemeProvider
        sessionOverride={{ userId: "u1", isPending: false }}
        initialTheme={initialTheme}
      >
        <ThemeProbe />
      </ThemeProvider>
    </QueryClientProvider>,
  );
}

test("seeded preference query wins over the initial theme", () => {
  const client = createClient();
  client.setQueryData(queryKeys.themePreference("u1"), { theme: "red-blue" });

  const html = renderTheme(client);

  assert.ok(html.includes("<output>red-blue</output>"));
  client.clear();
});

test("initialTheme seeds the first render while the preference query has no data", () => {
  const client = createClient();

  const html = renderTheme(client, "red-blue");

  assert.ok(html.includes("<output>red-blue</output>"));
  client.clear();
});

test("the first render falls back to emerald without data or an initial theme", () => {
  const client = createClient();

  const html = renderTheme(client);

  assert.ok(html.includes("<output>emerald</output>"));
  client.clear();
});
