import { healthyResponse } from "#vgclaw/lib/health";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/health")({
  server: {
    handlers: {
      GET: () =>healthyResponse()
    },
  },
});
