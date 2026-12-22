import type { AdvisorContext } from "#vgclaw/lib/teams/advisor-context.ts";
import { getCurrentTeamToolDef } from "#vgclaw/lib/teams/advisor.ts";
import { clientTools, fetchServerSentEvents, useChat, type UIMessage } from "@tanstack/ai-react";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  type PropsWithChildren,
} from "react";

export type TeamAdvisorContext = AdvisorContext;

export type TeamChatRef = {
  teamId: string;
  chatId: string;
};

export type ChatSession = ReturnType<typeof useChat> & {
  threadId: string;
};

// Exported for component tests that inject a stub session. The plan for VG-023
// names this export; the rule does not apply to test-support context exports.
// react-doctor-disable-next-line react-doctor/only-export-components
export const ChatSessionContext = createContext<ChatSession | null>(null);

export function useChatSession(): ChatSession {
  const session = useContext(ChatSessionContext);
  if (session === null) {
    throw new Error("useChatSession must be used within a ChatSessionProvider");
  }
  return session;
}

// Read-only tool factory: binds an execute that reads the latest advisor
// context from a mutable closure slot updated in an effect, so the client tool
// never holds a stale snapshot of the editor state and no ref is read during render.
function createAdvisorTools() {
  let latestAdvisor: TeamAdvisorContext | undefined;
  return {
    tools: clientTools(
      getCurrentTeamToolDef.client(() => {
        if (latestAdvisor === undefined) {
          throw new Error("The team editor is not available right now.");
        }
        return latestAdvisor;
      }),
    ),
    setAdvisor(next: TeamAdvisorContext | undefined) {
      latestAdvisor = next;
    },
  };
}

export type ChatSessionProviderProps = PropsWithChildren<{
  threadId: string;
  initialMessages?: UIMessage[];
  teamAdvisor?: TeamAdvisorContext;
  teamChat?: TeamChatRef;
  /**
   * Called once with the final transcript when this session unmounts, so the
   * owner can sync its cache. The server persists every delivered chunk before
   * the browser sees it, so the final local transcript equals the stored one.
   */
  onSessionEnd?: (messages: readonly UIMessage[]) => void;
}>;

export function ChatSessionProvider({
  threadId,
  initialMessages,
  teamAdvisor,
  teamChat,
  onSessionEnd,
  children,
}: Readonly<ChatSessionProviderProps>) {
  // Latest advisor context, reachable from callbacks that can run long after
  // the current render (client tool executions, queued sends, auto
  // continuations), so the tool always reports the in-editor roster including
  // unsaved edits instead of a snapshot captured when the session mounted.
  const advisorRef = useRef<TeamAdvisorContext | undefined>(teamAdvisor);
  useEffect(() => {
    advisorRef.current = teamAdvisor;
  }, [teamAdvisor]);

  // Created once when teamAdvisor is available: the execute closure reads from
  // latestAdvisor, which is kept current by the effect below. Only the team
  // page passes teamAdvisor, so the tool is not declared on general chat threads.
  const hasTeamAdvisor = teamAdvisor !== undefined;
  const advisorToolBinding = useMemo(
    () => (hasTeamAdvisor ? createAdvisorTools() : undefined),
    [hasTeamAdvisor],
  );
  const advisorTools = advisorToolBinding?.tools;
  useEffect(() => {
    advisorToolBinding?.setAdvisor(teamAdvisor);
  }, [advisorToolBinding, teamAdvisor]);

  // Hook-level forwardedProps are merged into every run's request body,
  // including the auto-continuation run that follows a client tool result
  // (a per-message body only covers the message that carried it). The server
  // validates the roster as well as the format on every request. Server tools
  // can therefore analyze unsaved edits without loading a persisted team.
  const forwardedProps = useMemo(() => {
    if (teamAdvisor === undefined && teamChat === undefined) {
      return;
    }
    return {
      ...(teamAdvisor === undefined ? {} : teamAdvisor),
      ...(teamChat === undefined ? {} : { teamChat }),
    };
  }, [teamAdvisor, teamChat]);

  const chat = useChat({
    connection: fetchServerSentEvents("/api/chat"),
    threadId,
    ...(initialMessages === undefined ? {} : { initialMessages }),
    ...(advisorTools === undefined ? {} : { tools: advisorTools }),
    ...(forwardedProps === undefined ? {} : { forwardedProps }),
  });

  // Track the latest transcript so the unmount callback sees the final state.
  const messagesRef = useRef<readonly UIMessage[]>(chat.messages);
  useEffect(() => {
    messagesRef.current = chat.messages;
  }, [chat.messages]);

  // Fire the end-of-session callback exactly once, on unmount (kept in a ref
  // so a new inline callback from the owner cannot retrigger it mid-session).
  const onSessionEndRef = useRef(onSessionEnd);
  useEffect(() => {
    onSessionEndRef.current = onSessionEnd;
  });
  useEffect(
    () => () => {
      onSessionEndRef.current?.(messagesRef.current);
    },
    [],
  );

  const session = useMemo<ChatSession>(() => ({ ...chat, threadId }), [chat, threadId]);

  return <ChatSessionContext.Provider value={session}>{children}</ChatSessionContext.Provider>;
}
