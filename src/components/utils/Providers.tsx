import { createTheme, MantineProvider, type MantineColorsTuple } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { PropsWithChildren } from "react";
import { TanStackDevtools } from "@tanstack/react-devtools";
import { ReactQueryDevtoolsPanel } from "@tanstack/react-query-devtools/production";
import { TanStackRouterDevtoolsPanel } from "@tanstack/react-router-devtools";
import { aiDevtoolsPlugin } from "@tanstack/react-ai-devtools";

const fontFamily = '"Pokemon Emerald", system-ui, sans-serif';

const emeraldPalette: MantineColorsTuple = [
  "#eaf2e2",
  "#d5e6d8",
  "#a8c89c",
  "#78c8b8",
  "#48a468",
  "#277240",
  "#2c5c44",
  "#244c38",
  "#1c3d2d",
  "#102018",
];

const theme = createTheme({
  fontFamily,
  headings: { fontFamily },
  defaultRadius: 0,
  cursorType: "pointer",
  primaryColor: "emerald",
  colors: {
    emerald: emeraldPalette,
  },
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
