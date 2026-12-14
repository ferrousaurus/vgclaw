import Chat from "#vgclaw/components/chat/index.tsx";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/chat/$threadId")({
  component: ChatThreadPage,
});

function ChatThreadPage() {
  const params = Route.useParams();

  return <Chat threadId={params.threadId} />;
}
