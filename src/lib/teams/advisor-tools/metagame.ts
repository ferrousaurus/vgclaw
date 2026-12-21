import type {
  fetchCachedHttpResponse,
  HttpCacheRedis,
  loadDefaultRedis,
  loadHttpCacheExpirySeconds,
} from "#vgclaw/lib/http-cache.ts";
import type { BattleFormat } from "#vgclaw/lib/teams/format.ts";
import { createResultMeta } from "#vgclaw/lib/teams/advisor-tools/data.ts";
import {
  maxMetagameResponseBytes,
  readBoundedResponseText,
} from "#vgclaw/lib/teams/advisor-tools/http-bounds.ts";

type HttpCacheModule = {
  fetchCachedHttpResponse: typeof fetchCachedHttpResponse;
  loadDefaultRedis: typeof loadDefaultRedis;
  loadHttpCacheExpirySeconds: typeof loadHttpCacheExpirySeconds;
};

export const pikalyticsChampionsUrl = "https://www.pikalytics.com/champions";
export const metagameUsageLimitation =
  "This tool returns top-species usage rows only; it does not provide common sets, items, moves, teammates, or threat matchup calculations.";

export type MetagameEntry = {
  rank: number | null;
  speciesName: string;
  usagePercent: number;
  winPercent: number | null;
  broughtPercent: number | null;
  leadsPercent: number | null;
  tier: string | null;
  types: string[];
};
export type MetagameParseResult =
  | {
      ok: true;
      format: string;
      regulationLabel: string | null;
      updatedLabel: string | null;
      gamesCount: number | null;
      entries: MetagameEntry[];
    }
  | { ok: false; reason: string; message: string };

function safeCodePoint(codePoint: number): string {
  // 0x10FFFF is the maximum Unicode code point.
  if (!Number.isFinite(codePoint) || codePoint < 0 || codePoint > 1_114_111) {
    return "\uFFFD";
  }
  // 0xD800-0xDFFF is the UTF-16 surrogate range.
  if (codePoint >= 55_296 && codePoint <= 57_343) {
    return "\uFFFD";
  }
  return String.fromCodePoint(codePoint);
}
function decodeHtmlEntities(value: string): string {
  return value
    .replaceAll(/&#x(?<hex>[0-9a-f]+);/gi, (_, hex: string) => safeCodePoint(parseInt(hex, 16)))
    .replaceAll(/&#(?<dec>\d+);/g, (_, dec: string) => safeCodePoint(Math.trunc(Number(dec))))
    .replaceAll("&amp;", "&")
    .replaceAll("&middot;", "·")
    .replaceAll("&apos;", "'")
    .replaceAll("&quot;", '"')
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">");
}
function getAttribute(openTag: string, name: string): string | null {
  const match = new RegExp(`\\b${name}="([^"]*)"`, "i").exec(openTag);
  return match ? decodeHtmlEntities(match[1]) : null;
}
function parseOptionalNumber(value: string | null): number | null {
  if (value === null || value.trim() === "") {
    return null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}
function parsePercentage(value: string | null): number | null {
  const parsed = parseOptionalNumber(value);
  if (parsed === null || parsed < 0 || parsed > 100) {
    return null;
  }
  return parsed;
}

export function parsePikalyticsChampionsHtml(html: string, limit: number): MetagameParseResult {
  const homeLandingTag = /<div[^>]*class="[^"]*\bhome-landing\b[^"]*"[^>]*>/i.exec(html)?.[0];
  const format =
    (homeLandingTag ? getAttribute(homeLandingTag, "data-format") : null) ??
    /data-format="(?<format>[^"]*champions[^"]*)"/i.exec(html)?.groups?.format ??
    null;
  if (
    format === null ||
    !/champions/i.test(format) ||
    !/vgc/i.test(format) ||
    /bss/i.test(format)
  ) {
    return {
      ok: false,
      reason: "parser_unrecognized",
      message:
        "The page did not expose an evidence-supported Pokémon Champions VGC doubles format marker (data-format). No usage data was inferred.",
    };
  }
  const kickerMatch = /<div class="home-kicker">(?<kicker>[\s\S]*?)<\/div>/i.exec(html);
  const kicker = kickerMatch?.groups?.kicker
    ? decodeHtmlEntities(kickerMatch.groups.kicker.replaceAll(/<[^>]+>/g, " ")).trim()
    : "";
  const regulationLabel =
    /(?<regulation>Reg\s+[A-Za-z0-9-]+)/i
      .exec(kicker)
      ?.groups?.regulation?.replaceAll(/\s+/g, " ") ?? null;
  const updatedLabel =
    /Updated\s+(?<updated>[^·]+?)(?:\s*·|\s*$)/i.exec(kicker)?.groups?.updated?.trim() ?? null;
  const gamesMatch = /(?<count>[\d,]+)\s+games/i.exec(kicker);
  const gamesCount = gamesMatch?.groups?.count
    ? Number(gamesMatch.groups.count.replaceAll(",", ""))
    : null;

  const entries: MetagameEntry[] = [];
  const cardPattern = /<a\b[^>]*class="[^"]*\bhome-card\b[^"]*"[^>]*>[\s\S]*?<\/a>/gi;
  let cardMatch: RegExpExecArray | null;
  while ((cardMatch = cardPattern.exec(html)) !== null) {
    const [cardHtml] = cardMatch;
    const openTag = /^<a\b[^>]*>/i.exec(cardHtml)?.[0] ?? "";
    const usagePercent = parsePercentage(getAttribute(openTag, "data-usage"));
    if (usagePercent === null) {
      continue;
    }
    const nameMatch = /<span class="home-card-name">(?<name>[\s\S]*?)<\/span>/i.exec(cardHtml);
    const hrefMatch = /href="(?<href>[^"]+)"/i.exec(openTag);
    const hrefName = hrefMatch?.groups?.href
      ? hrefMatch.groups.href.split("/").filter(Boolean).pop()
      : null;
    const speciesName = decodeHtmlEntities(
      (nameMatch?.groups?.name
        ? nameMatch.groups.name.replaceAll(/<[^>]+>/g, "")
        : (hrefName ?? "")
      ).trim(),
    );
    if (speciesName === "") {
      continue;
    }
    const rankMatch = /<span class="home-row-rank">(?<rank>\d+)<\/span>/i.exec(cardHtml);
    const tier = getAttribute(openTag, "data-tier");
    const typesRaw = getAttribute(openTag, "data-types") ?? "";
    entries.push({
      rank: rankMatch?.groups?.rank ? Number(rankMatch.groups.rank) : null,
      speciesName,
      usagePercent,
      winPercent: parsePercentage(getAttribute(openTag, "data-win")),
      broughtPercent: parsePercentage(getAttribute(openTag, "data-brought")),
      leadsPercent: parsePercentage(getAttribute(openTag, "data-leads")),
      tier: tier && tier.trim() !== "" ? tier.trim() : null,
      types: typesRaw
        .split(/\s+/)
        .map((type) => type.trim())
        .filter((type) => /^[a-z]+$/i.test(type)),
    });
  }
  if (entries.length === 0) {
    return {
      ok: false,
      reason: "parser_unrecognized",
      message:
        "The page format marker was recognized, but no evidence-supported home-card usage rows could be parsed. No usage data was inferred.",
    };
  }
  return {
    ok: true,
    format,
    regulationLabel,
    updatedLabel,
    gamesCount,
    entries: entries.slice(0, limit),
  };
}

type MetagameFetchOutcome =
  | { status: "ok"; body: string }
  | { status: "timeout" }
  | { status: "fetch_failed" }
  | { status: "redirect_blocked" }
  | { status: "http_status"; statusCode: number }
  | { status: "unexpected_content_type" }
  | { status: "response_too_large" }
  | { status: "response_read_failed" };

type MetagameDeps = {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  now?: () => Date;
  redis?: HttpCacheRedis;
  expirySeconds?: number;
};

type MetagameMeta = ReturnType<typeof createResultMeta>;

async function fetchMetagameDirect(
  fetchImpl: typeof fetch,
  timeoutMs: number,
): Promise<MetagameFetchOutcome> {
  try {
    const response = await fetchImpl(pikalyticsChampionsUrl, {
      method: "GET",
      redirect: "error",
      headers: { accept: "text/html" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (response.redirected) {
      return { status: "redirect_blocked" };
    }
    if (!response.ok) {
      return { status: "http_status", statusCode: response.status };
    }
    const contentType = response.headers.get("content-type") ?? "";
    if (contentType !== "" && !contentType.toLowerCase().includes("text/html")) {
      return { status: "unexpected_content_type" };
    }
    const textResult = await readBoundedResponseText(response, maxMetagameResponseBytes);
    if (textResult.status === "too_large") {
      return { status: "response_too_large" };
    }
    if (textResult.status === "read_failed") {
      return { status: "response_read_failed" };
    }
    return { status: "ok", body: textResult.text };
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    return {
      status: name === "TimeoutError" || name === "AbortError" ? "timeout" : "fetch_failed",
    };
  }
}

async function resolveMetagameFetch(
  deps: MetagameDeps,
  timeoutMs: number,
): Promise<{ outcome: MetagameFetchOutcome; fetchedAt?: string }> {
  // Injected fetch without Redis is a test-only bypass. Production resolves
  // through Redis, and injected Redis keeps the cache path testable.
  if (deps.redis === undefined && deps.fetchImpl !== undefined) {
    return { outcome: await fetchMetagameDirect(deps.fetchImpl, timeoutMs) };
  }
  let { redis } = deps;
  let { expirySeconds } = deps;
  let cache: HttpCacheModule | undefined;
  try {
    cache = await import("#vgclaw/lib/http-cache.ts");
    redis ??= await cache.loadDefaultRedis();
    expirySeconds ??= await cache.loadHttpCacheExpirySeconds("PIKALYTICS_EXPIRY_TIME");
  } catch {
    cache = undefined;
  }
  if (cache === undefined || redis === undefined || expirySeconds === undefined) {
    return {
      outcome: await fetchMetagameDirect(deps.fetchImpl ?? globalThis.fetch, timeoutMs),
    };
  }
  const result = await cache.fetchCachedHttpResponse(
    {
      provider: "pikalytics",
      url: pikalyticsChampionsUrl,
      expirySeconds,
      maxBytes: maxMetagameResponseBytes,
      timeoutMs,
      headers: { accept: "text/html" },
      contentTypeIncludes: "text/html",
      isCacheable: ({ body }) => parsePikalyticsChampionsHtml(body, 1).ok,
    },
    {
      redis,
      ...(deps.fetchImpl === undefined ? {} : { fetchImpl: deps.fetchImpl }),
      ...(deps.now === undefined ? {} : { now: deps.now }),
    },
  );
  if (result.ok) {
    return { outcome: { status: "ok", body: result.body }, fetchedAt: result.fetchedAt };
  }
  if (result.reason === "http_error") {
    return { outcome: { status: "http_status", statusCode: result.statusCode } };
  }
  if (result.reason === "network_error") {
    return { outcome: { status: "fetch_failed" } };
  }
  if (result.reason === "unexpected_content_type") {
    return { outcome: { status: "unexpected_content_type" } };
  }
  return { outcome: { status: result.reason } };
}

type MetagameUnavailableResult = {
  status: "unavailable";
  format: BattleFormat;
  sourceUrl: string;
  entries: never[];
  meta: MetagameMeta;
  reason: string;
  message: string;
};

function buildMetagameFailureResponse(
  outcome: Exclude<MetagameFetchOutcome, { status: "ok" }>,
  format: BattleFormat,
  meta: MetagameMeta,
): MetagameUnavailableResult {
  const failureBase = {
    status: "unavailable" as const,
    format,
    sourceUrl: pikalyticsChampionsUrl,
    entries: [],
    meta,
  };
  switch (outcome.status) {
    case "timeout":
    case "fetch_failed": {
      return {
        ...failureBase,
        reason: outcome.status,
        message:
          "Metagame source could not be fetched within the bounded allowlisted request (redirects are rejected). No static proxy data is returned.",
      };
    }
    case "redirect_blocked": {
      return {
        ...failureBase,
        reason: "redirect_blocked",
        message:
          "Metagame source responded with a redirect, which is rejected by policy. No data is returned.",
      };
    }
    case "http_status": {
      return {
        ...failureBase,
        reason: `http_status_${outcome.statusCode}`,
        message: "Metagame source returned a non-success status. No data is returned.",
      };
    }
    case "unexpected_content_type": {
      return {
        ...failureBase,
        reason: "unexpected_content_type",
        message: "Metagame source did not return HTML. No data is returned.",
      };
    }
    case "response_too_large": {
      return {
        ...failureBase,
        reason: "response_too_large",
        message:
          "Metagame source response exceeded the bounded response size. No data is returned.",
      };
    }
    case "response_read_failed": {
      return {
        ...failureBase,
        reason: "response_read_failed",
        message: "Metagame source response could not be read. No data is returned.",
      };
    }
  }
}

export async function getMetagameSnapshot(
  context: { battleFormat: BattleFormat },
  input: { limit?: number } = {},
  deps: MetagameDeps = {},
) {
  const meta = createResultMeta(
    [
      "Metagame data is fetched only from the fixed allowlisted URL https://www.pikalytics.com/champions with redirects rejected and a bounded timeout.",
      "Parsed fields come only from evidence in the published HTML (format marker, hero kicker, home-card data attributes); no static proxy data is fabricated.",
    ],
    [
      "Pikalytics Pokémon Champions usage is VGC doubles data; singles never reuses doubles usage and returns unavailable when no singles source is configured.",
      "Usage percentages are displayed statistics from the source page and are not recomputed or verified against replays.",
      "If the page structure cannot be parsed or the fetch fails, the result is structured unavailable rather than guessed usage.",
      metagameUsageLimitation,
    ],
  );
  const format = context.battleFormat;
  const limit = Math.max(1, Math.min(Math.trunc(input.limit ?? 10), 20));
  if (format === "singles") {
    return {
      status: "unavailable",
      reason: "singles_usage_not_configured",
      format,
      sourceUrl: pikalyticsChampionsUrl,
      entries: [],
      message:
        "The configured Pikalytics Champions page is VGC doubles usage data. Singles must not reuse doubles usage, and no singles-specific source is configured.",
      meta,
    };
  }

  const timeoutMs = Math.max(500, Math.min(deps.timeoutMs ?? 5000, 10_000));
  const { outcome, fetchedAt } = await resolveMetagameFetch(deps, timeoutMs);

  if (outcome.status !== "ok") {
    return buildMetagameFailureResponse(outcome, format, meta);
  }

  const parsed = parsePikalyticsChampionsHtml(outcome.body, limit);
  if (!parsed.ok) {
    return {
      status: "unavailable",
      reason: parsed.reason,
      format,
      sourceUrl: pikalyticsChampionsUrl,
      entries: [],
      message: parsed.message,
      meta,
    };
  }
  const now = deps.now ?? (() => new Date());
  return {
    status: "ok",
    format,
    sourceUrl: pikalyticsChampionsUrl,
    sourceFormat: parsed.format,
    regulationLabel: parsed.regulationLabel,
    updatedLabel: parsed.updatedLabel,
    gamesCount: parsed.gamesCount,
    retrievedAt: fetchedAt ?? now().toISOString(),
    limit,
    entryCount: parsed.entries.length,
    entries: parsed.entries,
    caveat:
      "Usage values are parsed from the source page as displayed; they describe the source's live Champions VGC doubles format, not the package reference dataset's regulation membership (which is unrecorded), and are not a guarantee of current meta or legality.",
    meta,
  };
}
