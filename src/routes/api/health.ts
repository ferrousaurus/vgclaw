import { createFileRoute } from "@tanstack/react-router";

export const getHealthApiHandler = () =>
  new Response(JSON.stringify({ status: "healthy" }), {
    status: 200,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
    },
  })

export const Route = createFileRoute("/api/health")({
  server: {
    handlers: {
      GET: getHealthApiHandler
    },
  },
});
