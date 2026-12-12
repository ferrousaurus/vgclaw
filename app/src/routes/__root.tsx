import { createRootRoute } from "@tanstack/react-router";
import RootComponent from "#components/utils/Root.tsx";

import "#styles/app.css";
import "#styles/mantine.css";

export const Route = createRootRoute({
  head: () => ({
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
