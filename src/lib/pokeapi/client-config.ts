import type { CreateClientConfig } from "#vgclaw/clients/pokeapi/client.gen.ts";
import { fetchPokeApiFromServer } from "#vgclaw/lib/pokeapi/server.ts";

function jsonError(status: number, code: string): Response {
  return Response.json(
    { error: code },
    {
      status,
      headers: { "content-type": "application/json" },
    },
  );
}

function failureResponse(result: Awaited<ReturnType<typeof fetchPokeApiFromServer>>): Response {
  if (result.status === "ok") {
    return new Response(result.body, {
      status: result.statusCode,
      headers: { "content-type": result.contentType },
    });
  }
  if (result.status === "invalid") {
    return jsonError(400, "invalid_pokeapi_path");
  }
  if (result.status === "http_error") {
    return jsonError(result.statusCode, `http_status_${result.statusCode}`);
  }
  switch (result.reason) {
    case "timeout": {
      return jsonError(504, "timeout");
    }
    case "redirect_blocked": {
      return jsonError(502, "redirect_blocked");
    }
    case "response_too_large": {
      return jsonError(502, "response_too_large");
    }
    case "response_read_failed": {
      return jsonError(502, "response_read_failed");
    }
    case "unexpected_content_type": {
      return jsonError(502, "unexpected_content_type");
    }
    case "network_error": {
      return jsonError(502, "network_error");
    }
  }
}

async function fetchThroughPokeApiCache(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  let request: Request;
  try {
    request = input instanceof Request ? input : new Request(input, init);
  } catch {
    return jsonError(400, "invalid_pokeapi_request");
  }
  if (request.method !== "GET") {
    return jsonError(405, "method_not_allowed");
  }

  let url: URL;
  try {
    url = new URL(request.url);
  } catch {
    return jsonError(400, "invalid_pokeapi_url");
  }
  if (
    url.protocol !== "https:" ||
    url.hostname !== "pokeapi.co" ||
    url.port !== "" ||
    url.username !== "" ||
    url.password !== ""
  ) {
    return jsonError(400, "unsupported_pokeapi_url");
  }
  if (!url.pathname.startsWith("/api/v2/")) {
    return jsonError(400, "unsupported_pokeapi_path");
  }

  const result = await fetchPokeApiFromServer({
    data: { pathAndQuery: `${url.pathname}${url.search}` },
  });
  return failureResponse(result);
}

export const createClientConfig: CreateClientConfig = (override) => ({
  ...override,
  fetch: fetchThroughPokeApiCache as typeof fetch,
});
