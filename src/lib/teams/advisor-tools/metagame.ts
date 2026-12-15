import type { BattleFormat } from "#vgclaw/lib/teams/format.ts";
import { createResultMeta } from "#vgclaw/lib/teams/advisor-tools/data.ts";
import {
  maxMetagameResponseBytes,
  readBoundedResponseText,
} from "#vgclaw/lib/teams/advisor-tools/http-bounds.ts";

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
  if (!Number.isFinite(codePoint) || codePoint < 0 || codePoint > 0x10ffff) return "\uFFFD";
  if (codePoint >= 0xd800 && codePoint <= 0xdfff) return "\uFFFD";
  return String.fromCodePoint(codePoint);
}
function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => safeCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => safeCodePoint(parseInt(dec, 10)))
    .replace(/&amp;/g, "&")
    .replace(/&middot;/g, "·")
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}
function getAttribute(openTag: string, name: string): string | null {
  const match = new RegExp(`\\b${name}="([^"]*)"`, "i").exec(openTag);
  return match ? decodeHtmlEntities(match[1]) : null;
}
function parseOptionalNumber(value: string | null): number | null {
  if (value === null || value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}
function parsePercentage(value: string | null): number | null {
  const parsed = parseOptionalNumber(value);
  if (parsed === null || parsed < 0 || parsed > 100) return null;
  return parsed;
}

export function parsePikalyticsChampionsHtml(html: string, limit: number): MetagameParseResult {
  const homeLandingTag = /<div[^>]*class="[^"]*\bhome-landing\b[^"]*"[^>]*>/i.exec(html)?.[0];
  const format =
    (homeLandingTag ? getAttribute(homeLandingTag, "data-format") : null) ??
    /data-format="([^"]*champions[^"]*)"/i.exec(html)?.[1] ??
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
  const kickerMatch = /<div class="home-kicker">([\s\S]*?)<\/div>/i.exec(html);
  const kicker = kickerMatch
    ? decodeHtmlEntities(kickerMatch[1].replace(/<[^>]+>/g, " ")).trim()
    : "";
  const regulationLabel = /(Reg\s+[A-Za-z0-9-]+)/i.exec(kicker)?.[1]?.replace(/\s+/g, " ") ?? null;
  const updatedLabel = /Updated\s+([^·]+?)(?:\s*·|\s*$)/i.exec(kicker)?.[1]?.trim() ?? null;
  const gamesMatch = /([\d,]+)\s+games/i.exec(kicker);
  const gamesCount = gamesMatch ? Number(gamesMatch[1].replace(/,/g, "")) : null;

  const entries: MetagameEntry[] = [];
  const cardPattern = /<a\b[^>]*class="[^"]*\bhome-card\b[^"]*"[^>]*>[\s\S]*?<\/a>/gi;
  let cardMatch: RegExpExecArray | null;
  while ((cardMatch = cardPattern.exec(html)) !== null) {
    const cardHtml = cardMatch[0];
    const openTag = /^<a\b[^>]*>/i.exec(cardHtml)?.[0] ?? "";
    const usagePercent = parsePercentage(getAttribute(openTag, "data-usage"));
    if (usagePercent === null) continue;
    const nameMatch = /<span class="home-card-name">([\s\S]*?)<\/span>/i.exec(cardHtml);
    const hrefMatch = /href="([^"]+)"/i.exec(openTag);
    const hrefName = hrefMatch ? hrefMatch[1].split("/").filter(Boolean).pop() : null;
    const speciesName = decodeHtmlEntities(
      (nameMatch ? nameMatch[1].replace(/<[^>]+>/g, "") : (hrefName ?? "")).trim(),
    );
    if (speciesName === "") continue;
    const rankMatch = /<span class="home-row-rank">(\d+)<\/span>/i.exec(cardHtml);
    const tier = getAttribute(openTag, "data-tier");
    const typesRaw = getAttribute(openTag, "data-types") ?? "";
    entries.push({
      rank: rankMatch ? Number(rankMatch[1]) : null,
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

export async function getMetagameSnapshot(
  context: { battleFormat: BattleFormat },
  input: { limit?: number } = {},
  deps: { fetchImpl?: typeof fetch; timeoutMs?: number; now?: () => Date } = {},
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

  const fetchImpl = deps.fetchImpl ?? globalThis.fetch;
  const timeoutMs = Math.max(500, Math.min(deps.timeoutMs ?? 5000, 10_000));
  let response: Response;
  try {
    response = await fetchImpl(pikalyticsChampionsUrl, {
      method: "GET",
      redirect: "error",
      headers: { accept: "text/html" },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    return {
      status: "unavailable",
      reason: name === "TimeoutError" || name === "AbortError" ? "timeout" : "fetch_failed",
      format,
      sourceUrl: pikalyticsChampionsUrl,
      entries: [],
      message:
        "Metagame source could not be fetched within the bounded allowlisted request (redirects are rejected). No static proxy data is returned.",
      meta,
    };
  }
  if (response.redirected) {
    return {
      status: "unavailable",
      reason: "redirect_blocked",
      format,
      sourceUrl: pikalyticsChampionsUrl,
      entries: [],
      message:
        "Metagame source responded with a redirect, which is rejected by policy. No data is returned.",
      meta,
    };
  }
  if (!response.ok) {
    return {
      status: "unavailable",
      reason: `http_status_${response.status}`,
      format,
      sourceUrl: pikalyticsChampionsUrl,
      entries: [],
      message: "Metagame source returned a non-success status. No data is returned.",
      meta,
    };
  }
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType !== "" && !contentType.toLowerCase().includes("text/html")) {
    return {
      status: "unavailable",
      reason: "unexpected_content_type",
      format,
      sourceUrl: pikalyticsChampionsUrl,
      entries: [],
      message: "Metagame source did not return HTML. No data is returned.",
      meta,
    };
  }
  const textResult = await readBoundedResponseText(response, maxMetagameResponseBytes);
  if (textResult.status === "too_large") {
    return {
      status: "unavailable",
      reason: "response_too_large",
      format,
      sourceUrl: pikalyticsChampionsUrl,
      entries: [],
      message: "Metagame source response exceeded the bounded response size. No data is returned.",
      meta,
    };
  }
  if (textResult.status === "read_failed") {
    return {
      status: "unavailable",
      reason: "response_read_failed",
      format,
      sourceUrl: pikalyticsChampionsUrl,
      entries: [],
      message: "Metagame source response could not be read. No data is returned.",
      meta,
    };
  }
  const parsed = parsePikalyticsChampionsHtml(textResult.text, limit);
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
    retrievedAt: now().toISOString(),
    limit,
    entryCount: parsed.entries.length,
    entries: parsed.entries,
    caveat:
      "Usage values are parsed from the source page as displayed; they describe the source's live Champions VGC doubles format, not the package reference dataset's regulation membership (which is unrecorded), and are not a guarantee of current meta or legality.",
    meta,
  };
}
