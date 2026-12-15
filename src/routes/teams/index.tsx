import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/teams/")({
  loader: () => {
    throw redirect({
      href: `/teams/${crypto.randomUUID()}`,
    });
  },
});
