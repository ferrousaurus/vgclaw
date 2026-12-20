import RootComponent from "#vgclaw/components/utils/Root.tsx";
import type { QueryClient } from "@tanstack/react-query";
import { createRootRouteWithContext } from "@tanstack/react-router";

import "#vgclaw/styles/app.css";
import "#vgclaw/styles/mantine.css";
import "#vgclaw/styles/themes.css";

export const Route = createRootRouteWithContext<{
  queryClient: QueryClient;
}>()({
  head: () => ({
    links: [{ rel: "icon", type: "image/svg+xml", href: "/favicon.svg" }],
    meta: [
      {
        charSet: "utf-8",
      },
      {
        name: "viewport",
        content: "width=device-width, initial-scale=1",
      },
      {
        title: "VGClaw",
      },
    ],
  }),
  component: RootComponent,
});
