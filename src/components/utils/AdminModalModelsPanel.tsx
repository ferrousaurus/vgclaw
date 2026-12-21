import {
  addChatModel,
  grantChatModel,
  revokeChatModel,
  setChatModelStatus,
} from "#vgclaw/lib/admin/server.ts";
import {
  adminChatModelsOptions,
  adminGrantUsersOptions,
  adminUserGrantsOptions,
} from "#vgclaw/lib/queries.ts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import AdminModalCatalogSection from "./AdminModalCatalogSection.tsx";
import AdminModalGrantsSection from "./AdminModalGrantsSection.tsx";
import type { AdminFeedback } from "./admin-modal-actions.ts";
import {
  createAddModelMutationOptions,
  createGrantModelMutationOptions,
  createRevokeModelMutationOptions,
  createSetModelStatusMutationOptions,
  type AdminGrantsTarget,
} from "./admin-model-actions.ts";
import { createModelPanelHandlers } from "./admin-model-handlers.ts";

/** Owns the model catalog and grants sections: their state, queries, and mutations. */
export default function AdminModalModelsPanel({ opened }: Readonly<{ opened: boolean }>) {
  const queryClient = useQueryClient();
  const addChatModelFn = useServerFn(addChatModel);
  const setChatModelStatusFn = useServerFn(setChatModelStatus);
  const grantChatModelFn = useServerFn(grantChatModel);
  const revokeChatModelFn = useServerFn(revokeChatModel);

  const [catalogFeedback, setCatalogFeedback] = useState<AdminFeedback>(null);
  const [addOpenrouterId, setAddOpenrouterId] = useState("");
  const [addDisplayName, setAddDisplayName] = useState("");
  const [grantsFeedback, setGrantsFeedback] = useState<AdminFeedback>(null);
  const [grantsTarget, setGrantsTarget] = useState<AdminGrantsTarget | null>(null);

  const chatModelsQuery = useQuery({
    ...adminChatModelsOptions(),
    enabled: opened,
  });
  const grantUsersQuery = useQuery({
    ...adminGrantUsersOptions(),
    enabled: opened,
  });
  const userGrantsQuery = useQuery({
    ...adminUserGrantsOptions(grantsTarget?.id ?? ""),
    enabled: opened && grantsTarget !== null,
  });

  const addModelMutation = useMutation(
    createAddModelMutationOptions(addChatModelFn, queryClient, setCatalogFeedback, () => {
      setAddOpenrouterId("");
      setAddDisplayName("");
    }),
  );
  const setModelStatusMutation = useMutation(
    createSetModelStatusMutationOptions(setChatModelStatusFn, queryClient, setCatalogFeedback),
  );
  const grantMutation = useMutation(
    createGrantModelMutationOptions(grantChatModelFn, queryClient, setGrantsFeedback),
  );
  const revokeMutation = useMutation(
    createRevokeModelMutationOptions(revokeChatModelFn, queryClient, setGrantsFeedback),
  );

  const isAddingModel = addModelMutation.isPending;
  const statusBusyModelId = setModelStatusMutation.isPending
    ? (setModelStatusMutation.variables?.modelId ?? null)
    : null;
  const grantBusyModelId =
    grantMutation.isPending || revokeMutation.isPending
      ? (grantMutation.variables?.modelId ?? revokeMutation.variables?.modelId ?? null)
      : null;

  const {
    handleOpenrouterIdChange,
    handleDisplayNameChange,
    handleAddModel,
    handleSetStatus,
    handleSelectGrantUser,
    handleGrant,
    handleRevoke,
  } = createModelPanelHandlers({
    addOpenrouterId,
    addDisplayName,
    grantsTarget,
    catalogFeedback,
    grantsFeedback,
    addModelMutation,
    setModelStatusMutation,
    grantMutation,
    revokeMutation,
    setAddOpenrouterId,
    setAddDisplayName,
    setCatalogFeedback,
    setGrantsFeedback,
    setGrantsTarget,
  });

  return (
    <>
      <AdminModalCatalogSection
        isPending={chatModelsQuery.isPending}
        isError={chatModelsQuery.isError}
        error={chatModelsQuery.error}
        isFetching={chatModelsQuery.isFetching}
        modelsData={chatModelsQuery.data}
        addOpenrouterId={addOpenrouterId}
        addDisplayName={addDisplayName}
        isAdding={isAddingModel}
        statusBusyModelId={statusBusyModelId}
        feedback={catalogFeedback}
        onOpenrouterIdChange={handleOpenrouterIdChange}
        onDisplayNameChange={handleDisplayNameChange}
        onAddModel={handleAddModel}
        onSetStatus={handleSetStatus}
        onRefresh={() => void chatModelsQuery.refetch()}
      />
      <AdminModalGrantsSection
        isUsersPending={grantUsersQuery.isPending}
        isUsersError={grantUsersQuery.isError}
        usersError={grantUsersQuery.error}
        isUsersFetching={grantUsersQuery.isFetching}
        usersData={grantUsersQuery.data}
        modelsData={chatModelsQuery.data}
        target={grantsTarget}
        isGrantsPending={userGrantsQuery.isPending}
        isGrantsError={userGrantsQuery.isError}
        grantsError={userGrantsQuery.error}
        grantsData={userGrantsQuery.data}
        grantBusyModelId={grantBusyModelId}
        feedback={grantsFeedback}
        onSelectUser={handleSelectGrantUser}
        onGrant={handleGrant}
        onRevoke={handleRevoke}
        onRefreshUsers={() => void grantUsersQuery.refetch()}
      />
    </>
  );
}
