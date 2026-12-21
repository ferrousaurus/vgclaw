import { queryKeys } from "#vgclaw/lib/query-keys.ts";
import { teamDetailOptions } from "#vgclaw/lib/queries.ts";
import type { BattleFormat } from "#vgclaw/lib/teams/format.ts";
import type { Roster } from "#vgclaw/lib/teams/roster.ts";
import { saveTeam } from "#vgclaw/lib/teams/server.ts";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";

type TeamSnapshot = {
  name: string;
  description: string;
  roster: Roster;
  battleFormat: BattleFormat;
};

function isSameSnapshot(a: TeamSnapshot, b: TeamSnapshot): boolean {
  return (
    a.name === b.name &&
    a.description === b.description &&
    a.roster === b.roster &&
    a.battleFormat === b.battleFormat
  );
}

function useTeamSaveMutation(teamId: string) {
  const queryClient = useQueryClient();
  const saveTeamFn = useServerFn(saveTeam);
  const saveTeamMutation = useMutation({
    mutationFn: async (snapshot: TeamSnapshot) => {
      const result = await saveTeamFn({
        data: {
          teamId,
          name: snapshot.name,
          description: snapshot.description,
          roster: snapshot.roster,
          battleFormat: snapshot.battleFormat,
        },
      });
      if (result.status === "unauthenticated") {
        throw new Error("Please log in to save changes.");
      }
      if (result.status === "forbidden") {
        throw new Error("This team is not associated with you.");
      }
      return result.team;
    },
  });

  return { queryClient, saveTeamMutation };
}

export function useTeamAutosave(
  teamId: string,
  initialName: string,
  initialDescription: string,
  initialRoster: Roster,
  initialBattleFormat: BattleFormat,
) {
  const [name, setName] = useState<string>(() => initialName);
  const [description, setDescription] = useState<string>(() => initialDescription);
  const [roster, setRoster] = useState<Roster>(() => initialRoster);
  const [battleFormat, setBattleFormat] = useState<BattleFormat>(() => initialBattleFormat);
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [saveError, setSaveError] = useState<string | null>(null);

  const { queryClient, saveTeamMutation } = useTeamSaveMutation(teamId);
  const initialSnapshot: TeamSnapshot = {
    name: initialName,
    description: initialDescription,
    roster: initialRoster,
    battleFormat: initialBattleFormat,
  };
  const latestSnapshotRef = useRef<TeamSnapshot>(initialSnapshot);
  const lastPersistedSnapshotRef = useRef<TeamSnapshot>(initialSnapshot);
  const isFlushingRef = useRef(false);
  const isMountedRef = useRef(true);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flushSaveRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (saveTimerRef.current !== null) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      // Pending edits must still save after leaving the editor; flushSave's in-flight guard
      // and isMountedRef-guarded setState make that safe.
      if (!isSameSnapshot(latestSnapshotRef.current, lastPersistedSnapshotRef.current)) {
        void flushSaveRef.current();
      }
    };
  }, []);

  async function flushSave() {
    if (saveTimerRef.current !== null) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }

    if (isFlushingRef.current) {
      return;
    }
    if (isSameSnapshot(latestSnapshotRef.current, lastPersistedSnapshotRef.current)) {
      return;
    }

    if (isMountedRef.current) {
      setSaveStatus("saving");
      setSaveError(null);
    }

    // Synchronous lock, immune to render timing, matching the original isSavingRef guarantee.
    isFlushingRef.current = true;
    try {
      while (!isSameSnapshot(latestSnapshotRef.current, lastPersistedSnapshotRef.current)) {
        const snapshotToSave = latestSnapshotRef.current;
        const savedTeam = await saveTeamMutation.mutateAsync(snapshotToSave);
        lastPersistedSnapshotRef.current = snapshotToSave;
        // Advance the shared cache to the persisted snapshot. The live editor draft is
        // local state and is never overwritten by this.
        queryClient.setQueryData(teamDetailOptions(teamId).queryKey, {
          status: "ok",
          team: savedTeam,
        });
      }

      // Invalidating the list keeps the index fresh; the detail cache was already advanced
      // to the saved team.
      queryClient.invalidateQueries({ queryKey: queryKeys.teamsList() });

      if (isMountedRef.current) {
        setSaveStatus("saved");
        setSaveError(null);
      }
    } catch (error) {
      if (isMountedRef.current) {
        setSaveStatus("error");
        setSaveError(error instanceof Error ? error.message : "Failed to save team.");
      }
    } finally {
      isFlushingRef.current = false;
    }
  }

  useEffect(() => {
    flushSaveRef.current = flushSave;
  });

  useEffect(() => {
    const nextSnapshot: TeamSnapshot = { name, description, roster, battleFormat };
    latestSnapshotRef.current = nextSnapshot;

    if (isSameSnapshot(nextSnapshot, lastPersistedSnapshotRef.current)) {
      // isPending is intentionally not an effect dependency: re-running the debounce effect
      // when a save starts or ends would schedule extra saves.
      if (!saveTeamMutation.isPending) {
        // oxlint-disable-next-line react/set-state-in-effect
        setSaveStatus((status) => (status === "saving" || status === "error" ? "idle" : status));
        setSaveError(null);
      }
      return;
    }

    setSaveStatus("saving");
    setSaveError(null);

    if (saveTimerRef.current !== null) {
      clearTimeout(saveTimerRef.current);
    }

    saveTimerRef.current = setTimeout(() => {
      saveTimerRef.current = null;
      void flushSaveRef.current();
    }, 500);

    return () => {
      if (saveTimerRef.current !== null) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
    // oxlint-disable-next-line react/exhaustive-deps
  }, [name, description, roster, battleFormat]);

  return {
    name,
    setName,
    description,
    setDescription,
    roster,
    setRoster,
    battleFormat,
    setBattleFormat,
    saveStatus,
    saveError,
    flushSave,
    isMountedRef,
  };
}
