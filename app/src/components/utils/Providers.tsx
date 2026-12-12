import { createTheme, MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { PropsWithChildren } from "react";
import { TanStackDevtools } from "@tanstack/react-devtools";
import { ReactQueryDevtoolsPanel } from "@tanstack/react-query-devtools/production";
import { TanStackRouterDevtoolsPanel } from "@tanstack/react-router-devtools";
import { aiDevtoolsPlugin } from "@tanstack/react-ai-devtools";

const fontFamily = '"Pokemon Emerald", system-ui, sans-serif';

const theme = createTheme({
  fontFamily,
  headings: { fontFamily },
});

const queryClient = new QueryClient();

export type ProvidersProps = PropsWithChildren;

export default function Providers({ children }: Readonly<ProvidersProps>) {
  return (
    <QueryClientProvider client={queryClient}>
      <MantineProvider theme={theme}>{children}</MantineProvider>
      <TanStackDevtools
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
    </QueryClientProvider>
  );
}
