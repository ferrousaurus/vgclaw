import RootComponent from "#vgclaw/components/utils/Root.tsx";
import { createRootRoute } from "@tanstack/react-router";

import "#vgclaw/styles/app.css";
import "#vgclaw/styles/mantine.css";
import "#vgclaw/styles/emerald.css";

export const Route = createRootRoute({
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
