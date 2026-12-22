export type TeamEditorTitleData = { status: string; team?: { name: string } };

/** Title for the team editor route; empty or missing names use the fallback. */
export function getTeamEditorTitle(data?: TeamEditorTitleData): string {
  const name = data?.status === "ok" ? data.team?.name : undefined;

  if (typeof name === "string" && name.length > 0) {
    return `${name} · VGClaw`;
  }

  return "Team · VGClaw";
}
