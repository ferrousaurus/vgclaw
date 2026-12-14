import { createFileRoute } from "@tanstack/react-router";
import { Box } from "@mantine/core";

export type HomePageProps = Record<string, never>;

function HomePage(_props: Readonly<HomePageProps>) {
  return <Box />;
}

export const Route = createFileRoute("/")({
  component: HomePage,
});
