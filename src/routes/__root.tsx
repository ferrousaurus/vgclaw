import RootComponent from "#vgclaw/components/utils/Root.tsx";
import { getThemeCookiePreference } from "#vgclaw/lib/theme/server.ts";
import type { QueryClient } from "@tanstack/react-query";
import { createRootRouteWithContext } from "@tanstack/react-router";

import "#vgclaw/styles/app.css";
import "#vgclaw/styles/mantine.css";
import "#vgclaw/styles/themes.css";

export const Route = createRootRouteWithContext<{
  queryClient: QueryClient;
}>()({
  loader: () => getThemeCookiePreference(),
  head: () => ({
    links: [{ rel: "icon", type: "image/svg+xml", href: "/favicon.svg" }],
    meta: [
      {
        charSet: "utf8",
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
