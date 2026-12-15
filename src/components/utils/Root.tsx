import { HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import { AppShell, ColorSchemeScript, mantineHtmlProps } from "@mantine/core";
import AppHeader from "./AppHeader.tsx";
import Providers from "./Providers.tsx";

export default function RootComponent() {
  return (
    <html lang="en" {...mantineHtmlProps}>
      <head>
        <HeadContent />
        <ColorSchemeScript />
      </head>
      <body>
        <Providers>
          <AppShell header={{ height: 56 }} padding={0}>
            <AppShell.Header>
              <AppHeader />
            </AppShell.Header>
            <AppShell.Main>
              <Outlet />
            </AppShell.Main>
          </AppShell>
        </Providers>
        <Scripts />
      </body>
    </html>
  );
}
