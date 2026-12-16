import Chat from "#vgclaw/components/chat/index.tsx";
import common from "#vgclaw/styles/UiCommon.module.css";
import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/chat/$threadId")({
  component: ChatThreadPage,
});

function ChatThreadPage() {
  const params = Route.useParams();

  return (
    <div className={common.stage}>
      <div
        className={common.frame}
        style={{
          maxWidth: 880,
          height: "calc(100dvh - var(--app-shell-header-offset, 56px) - 52px)",
          minHeight: 460,
        }}
      >
        <header className={common.topBar}>
          <h1 className={common.topBarTitle}>
            <span className={common.topBarEmblem} aria-hidden="true" />
            <span>AI ADVISOR</span>
          </h1>
          <div className={common.topBarActions}>
            <span className={common.metaBadge}>THREAD #{params.threadId.slice(0, 8)}</span>
            <Link
              to="/chat"
              className={common.metaBadge}
              style={{ textDecoration: "none", color: "var(--ui-secondary-ink)" }}
            >
              NEW CHAT
            </Link>
          </div>
        </header>

        <Chat
          threadId={params.threadId}
          emptyHint="Ask about movesets, type matchups, held items, or competitive strategy."
        />
      </div>
    </div>
  );
}
