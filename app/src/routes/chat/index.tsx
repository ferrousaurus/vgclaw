import { createFileRoute } from "@tanstack/react-router";
import { redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/chat/")({
  loader: () => {
    throw redirect({
      href: `/chat/${crypto.randomUUID()}`,
    });
  },
});
