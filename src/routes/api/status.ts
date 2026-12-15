import { createFileRoute } from "@tanstack/react-router";
import { readinessResponse } from "#vgclaw/lib/health.ts";

export const Route = createFileRoute("/api/status")({
  server: {
    handlers: {
      GET: () => readinessResponse(),
    },
  },
});
