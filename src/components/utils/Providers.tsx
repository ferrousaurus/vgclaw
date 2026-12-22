import { aiDevtoolsPlugin } from "@tanstack/react-ai-devtools";
import { TanStackDevtools } from "@tanstack/react-devtools";
import { QueryClientProvider } from "@tanstack/react-query";
import { ReactQueryDevtoolsPanel } from "@tanstack/react-query-devtools/production";
import { TanStackRouterDevtoolsPanel } from "@tanstack/react-router-devtools";
import { useRouteContext } from "@tanstack/react-router";
import type { ThemeId } from "#vgclaw/lib/themes.ts";
import type { PropsWithChildren } from "react";
import ThemeProvider from "./ThemeProvider.tsx";

export type ProvidersProps = PropsWithChildren<{ initialTheme?: ThemeId }>;

export default function Providers({ children, initialTheme }: Readonly<ProvidersProps>) {
  // The router owns the QueryClient (fresh per SSR request, created in
  // getRouter); this is the single React provider that hands it to the tree.
  const queryClient = useRouteContext({
    from: "__root__",
    select: (context) => context.queryClient,
  });

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider initialTheme={initialTheme}>{children}</ThemeProvider>
      {import.meta.env.DEV && (
        <TanStackDevtools
          config={{ position: "bottom-left" }}
          plugins={[
            {
              name: "TanStack Query",
              render: <ReactQueryDevtoolsPanel />,
            },
            {
              name: "TanStack Router",
              render: <TanStackRouterDevtoolsPanel />,
            },
            aiDevtoolsPlugin(),
          ]}
        />
      )}
    </QueryClientProvider>
  );
}
