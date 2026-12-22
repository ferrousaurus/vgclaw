import type { DeleteTarget } from "#vgclaw/components/teams/TeamCard.tsx";
import TeamsIndexView from "#vgclaw/components/teams/TeamsIndexView.tsx";
import {
  TeamsLoadErrorPanel,
  TeamsLoadingPanel,
  TeamsLoginRequiredPanel,
} from "#vgclaw/components/teams/TeamsStatusPanels.tsx";
import { queryKeys } from "#vgclaw/lib/query-keys.ts";
import { teamsListOptions } from "#vgclaw/lib/queries.ts";
import { createTeam, deleteTeam } from "#vgclaw/lib/teams/server.ts";
import { noop, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";

export const Route = createFileRoute("/teams/")({
  // eslint-disable-next-line promise/prefer-await-to-then -- fire-and-forget loader: the query warms the cache without blocking navigation, and a failed prefetch must not break the route.
  loader: ({ context }) => context.queryClient.query(teamsListOptions()).catch(noop),
  head: () => ({ meta: [{ title: "Teams · VGClaw" }] }),
  component: TeamsIndexPage,
});

function getMutationError(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return fallback;
}

function TeamsIndexPage() {
  const teamsQuery = useQuery(teamsListOptions());
  const { data } = teamsQuery;
  const queryClient = useQueryClient();
  const createTeamFn = useServerFn(createTeam);
  const deleteTeamFn = useServerFn(deleteTeam);
  const navigate = useNavigate();
  const router = useRouter();

  const [teamToDelete, setTeamToDelete] = useState<DeleteTarget | null>(null);

  const createTeamMutation = useMutation({
    mutationFn: async () => {
      const result = await createTeamFn();

      if (result.status === "unauthenticated") {
        return { status: "unauthenticated" } as const;
      }

      if (result.status !== "ok") {
        throw new Error("Could not create a new team. Please try again.");
      }

      return { status: "ok", team: result.team } as const;
    },
    onSuccess: (result) => {
      if (result.status === "unauthenticated") {
        void router.invalidate();
        return;
      }

      queryClient.invalidateQueries({ queryKey: queryKeys.teamsList() });
      void navigate({
        to: "/teams/$teamId",
        params: { teamId: result.team.id },
      });
    },
  });

  const deleteTeamMutation = useMutation({
    mutationFn: async (teamId: string) => {
      const result = await deleteTeamFn({ data: { teamId } });

      if (result.status === "unauthenticated") {
        return { status: "unauthenticated" } as const;
      }

      if (result.status === "forbidden") {
        throw new Error(
          "This team could not be deleted. It may have already been removed or you no longer have access.",
        );
      }

      return { status: "ok" } as const;
    },
    onSuccess: async (result, variables) => {
      if (result.status === "unauthenticated") {
        setTeamToDelete(null);
        await router.invalidate();
        return;
      }

      setTeamToDelete(null);
      queryClient.removeQueries({ queryKey: queryKeys.team(variables) });
      await queryClient.invalidateQueries({ queryKey: queryKeys.teamsList() });
    },
  });

  const isCreating = createTeamMutation.isPending;
  const createError = createTeamMutation.isError
    ? getMutationError(createTeamMutation.error, "Unable to create team. Please try again.")
    : null;

  const isDeleting = deleteTeamMutation.isPending;
  const deleteError = deleteTeamMutation.isError
    ? getMutationError(deleteTeamMutation.error, "Unable to delete team. Please try again.")
    : null;

  function openDeleteModal(target: DeleteTarget) {
    if (isDeleting) {
      return;
    }
    deleteTeamMutation.reset();
    setTeamToDelete(target);
  }

  function closeDeleteModal() {
    if (isDeleting) {
      return;
    }
    deleteTeamMutation.reset();
    setTeamToDelete(null);
  }

  function handleConfirmDelete() {
    if (isDeleting || teamToDelete === null) {
      return;
    }

    deleteTeamMutation.mutate(teamToDelete.id);
  }

  function handleCreateTeam() {
    if (isCreating) {
      return;
    }

    createTeamMutation.mutate();
  }

  if (teamsQuery.isError) {
    const message =
      teamsQuery.error instanceof Error && teamsQuery.error.message
        ? teamsQuery.error.message
        : "Could not load your teams. Please try again.";

    return <TeamsLoadErrorPanel message={message} onRetry={() => void teamsQuery.refetch()} />;
  }

  if (teamsQuery.isPending) {
    return <TeamsLoadingPanel />;
  }

  if (data?.status === "unauthenticated") {
    return <TeamsLoginRequiredPanel />;
  }

  const teams = data?.status === "ok" ? data.teams : [];

  return (
    <TeamsIndexView
      teams={teams}
      isCreating={isCreating}
      isDeleting={isDeleting}
      createError={createError}
      deleteError={deleteError}
      teamToDelete={teamToDelete}
      onCreateTeam={handleCreateTeam}
      onOpenDelete={openDeleteModal}
      onCloseDelete={closeDeleteModal}
      onConfirmDelete={handleConfirmDelete}
    />
  );
}
