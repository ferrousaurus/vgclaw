import {
  approveUser,
  getUserChatCaps,
  promoteUser,
  setUserChatCaps,
} from "#vgclaw/lib/admin/server.ts";
import { adminPendingUsersOptions } from "#vgclaw/lib/queries.ts";
import { Modal, Stack } from "@mantine/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import AdminModalChatCapsSection from "./AdminModalChatCapsSection.tsx";
import AdminModalPendingSection from "./AdminModalPendingSection.tsx";
import AdminModalPromoteSection from "./AdminModalPromoteSection.tsx";
import {
  createApproveMutationOptions,
  createLoadCapsMutationOptions,
  createPromoteMutationOptions,
  createSaveCapsMutationOptions,
  type AdminCapsTarget,
  type AdminFeedback,
} from "./admin-modal-actions.ts";
import { createAdminModalHandlers, createCapsHandlers } from "./admin-modal-handlers.ts";
import AdminModalModelsPanel from "./AdminModalModelsPanel.tsx";

export type AdminModalProps = {
  opened: boolean;
  onClose: () => void;
};

export default function AdminModal({ opened, onClose }: Readonly<AdminModalProps>) {
  const queryClient = useQueryClient();
  const approveUserFn = useServerFn(approveUser);
  const promoteUserFn = useServerFn(promoteUser);
  const getUserChatCapsFn = useServerFn(getUserChatCaps);
  const setUserChatCapsFn = useServerFn(setUserChatCaps);

  const [approveFeedback, setApproveFeedback] = useState<AdminFeedback>(null);
  const [discordUsername, setDiscordUsername] = useState("");
  const [promoteFeedback, setPromoteFeedback] = useState<AdminFeedback>(null);
  const [capsLookupUsername, setCapsLookupUsername] = useState("");
  const [capsFeedback, setCapsFeedback] = useState<AdminFeedback>(null);
  const [capsTarget, setCapsTarget] = useState<AdminCapsTarget | null>(null);
  const [capsRateInput, setCapsRateInput] = useState("");
  const [capsSpendInput, setCapsSpendInput] = useState("");
  const [capsConcurrentInput, setCapsConcurrentInput] = useState("");

  const pendingUsersQuery = useQuery({
    ...adminPendingUsersOptions(),
    enabled: opened,
  });

  const approveMutation = useMutation(
    createApproveMutationOptions(approveUserFn, queryClient, setApproveFeedback),
  );
  const promoteMutation = useMutation(
    createPromoteMutationOptions(
      promoteUserFn,
      queryClient,
      setPromoteFeedback,
      setDiscordUsername,
    ),
  );
  const loadCapsMutation = useMutation(
    createLoadCapsMutationOptions(getUserChatCapsFn, queryClient, {
      setCapsFeedback,
      setCapsTarget,
      setCapsRateInput,
      setCapsSpendInput,
      setCapsConcurrentInput,
    }),
  );
  const saveCapsMutation = useMutation(
    createSaveCapsMutationOptions(setUserChatCapsFn, queryClient, {
      setCapsTarget,
      setCapsFeedback,
    }),
  );

  const approvingUserId = approveMutation.isPending
    ? (approveMutation.variables?.userId ?? null)
    : null;
  const isPromoting = promoteMutation.isPending;
  const isLoadingCaps = loadCapsMutation.isPending;
  const isSavingCaps = saveCapsMutation.isPending;
  const isBusy =
    approveMutation.isPending || promoteMutation.isPending || isLoadingCaps || isSavingCaps;

  const { handleClose, handleApprove, handleDiscordUsernameChange, handlePromote } =
    createAdminModalHandlers({
      onClose,
      isBusy,
      discordUsername,
      promoteFeedback,
      approveMutation,
      promoteMutation,
      setApproveFeedback,
      setPromoteFeedback,
      setCapsFeedback,
      setDiscordUsername,
    });

  const {
    handleCapsLookupUsernameChange,
    handleCapsRateInputChange,
    handleCapsSpendInputChange,
    handleCapsConcurrentInputChange,
    handleLoadCaps,
    handleSaveCaps,
  } = createCapsHandlers({
    isLoadingCaps,
    isSavingCaps,
    capsLookupUsername,
    capsRateInput,
    capsSpendInput,
    capsConcurrentInput,
    capsTarget,
    capsFeedback,
    loadCapsMutation,
    saveCapsMutation,
    setCapsLookupUsername,
    setCapsRateInput,
    setCapsSpendInput,
    setCapsConcurrentInput,
    setCapsFeedback,
  });

  return (
    <Modal
      opened={opened}
      onClose={handleClose}
      title="ADMIN CONTROLS"
      size="lg"
      centered
      closeOnClickOutside={!isBusy}
      closeOnEscape={!isBusy}
      withCloseButton={!isBusy}
    >
      <Stack gap="md">
        <AdminModalPendingSection
          isPending={pendingUsersQuery.isPending}
          isError={pendingUsersQuery.isError}
          error={pendingUsersQuery.error}
          isFetching={pendingUsersQuery.isFetching}
          pendingData={pendingUsersQuery.data}
          approvingUserId={approvingUserId}
          feedback={approveFeedback}
          onApprove={handleApprove}
          onRefresh={() => void pendingUsersQuery.refetch()}
        />
        <AdminModalPromoteSection
          discordUsername={discordUsername}
          isPromoting={isPromoting}
          feedback={promoteFeedback}
          onDiscordUsernameChange={handleDiscordUsernameChange}
          onSubmit={handlePromote}
        />
        <AdminModalChatCapsSection
          capsLookupUsername={capsLookupUsername}
          isLoadingCaps={isLoadingCaps}
          isSavingCaps={isSavingCaps}
          feedback={capsFeedback}
          capsTarget={capsTarget}
          capsRateInput={capsRateInput}
          capsSpendInput={capsSpendInput}
          capsConcurrentInput={capsConcurrentInput}
          onCapsLookupUsernameChange={handleCapsLookupUsernameChange}
          onCapsRateInputChange={handleCapsRateInputChange}
          onCapsSpendInputChange={handleCapsSpendInputChange}
          onCapsConcurrentInputChange={handleCapsConcurrentInputChange}
          onLoadCaps={handleLoadCaps}
          onSaveCaps={handleSaveCaps}
        />
        <AdminModalModelsPanel opened={opened} />
      </Stack>
    </Modal>
  );
}
