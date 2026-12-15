import { createFileRoute } from "@tanstack/react-router";
import { healthyResponse } from "#vgclaw/lib/health.ts";

export const Route = createFileRoute("/api/health")({
  server: {
    handlers: {
      GET: () => healthyResponse(),
    },
  },
});
