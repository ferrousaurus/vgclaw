import { HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import { ColorSchemeScript, mantineHtmlProps } from "@mantine/core";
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
          <Outlet />
        </Providers>
        <Scripts />
      </body>
    </html>
  );
}
