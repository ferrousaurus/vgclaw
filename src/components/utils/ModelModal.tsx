import { setMyChatModel } from "#vgclaw/lib/models/server.ts";
import type { SetMyChatModelInput } from "#vgclaw/lib/models/selection.ts";
import { myChatModelsOptions } from "#vgclaw/lib/queries.ts";
import { queryKeys } from "#vgclaw/lib/query-keys.ts";
import { Alert, Button, Group, Loader, Modal, Stack } from "@mantine/core";
import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
  type UseMutationOptions,
} from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState, type Dispatch, type SetStateAction } from "react";
import { ENV } from "varlock/env";
import classes from "./ModelModal.module.css";

export type ModelModalProps = {
  opened: boolean;
  onClose: () => void;
};

type FeedbackState = {
  kind: "success" | "error";
  message: string;
} | null;

const DEFAULT_CARD_ID = "default";

type ModelCardSpec = {
  id: string;
  title: string;
  identifier: string;
  description: string;
};

type SetMyChatModelFn = (
  ...args: Parameters<typeof setMyChatModel>
) => ReturnType<typeof setMyChatModel>;

type SelectModelResult = Extract<Awaited<ReturnType<typeof setMyChatModel>>, { status: "ok" }>;

function createSelectModelMutationOptions(
  setMyChatModelFn: SetMyChatModelFn,
  queryClient: QueryClient,
  setFeedback: Dispatch<SetStateAction<FeedbackState>>,
): UseMutationOptions<SelectModelResult, Error, SetMyChatModelInput> {
  return {
    mutationFn: async (choice) => {
      const result = await setMyChatModelFn({ data: choice });

      if (result.status === "ok") {
        return result;
      }

      if (result.status === "unauthenticated" || result.status === "pending") {
        throw new Error(
          "Your account can no longer pick a chat model. Sign in again or ask an administrator.",
        );
      }

      throw new Error("That model is no longer available to you. Pick another one.");
    },
    onSuccess: async () => {
      setFeedback(null);
      await queryClient.invalidateQueries({ queryKey: queryKeys.myChatModels() });
    },
    onError: (error) => {
      setFeedback({
        kind: "error",
        message:
          error instanceof Error && error.message
            ? error.message
            : "Unable to save your chat model. Please try again.",
      });
    },
  };
}

function buildCards(
  models: readonly { id: string; openrouterId: string; displayName: string }[],
): ModelCardSpec[] {
  const defaultCard: ModelCardSpec = {
    id: DEFAULT_CARD_ID,
    title: "DEFAULT",
    identifier: ENV.OPENROUTER_DEFAULT_MODEL,
    description: "The deployment's fallback model — used whenever you have no other selection.",
  };
  const grantedCards = models.map((model) => ({
    id: model.id,
    title: model.displayName,
    identifier: model.openrouterId,
    description: "Granted by an administrator.",
  }));
  return [defaultCard, ...grantedCards];
}

function choiceFor(cardId: string): SetMyChatModelInput {
  return cardId === DEFAULT_CARD_ID ? { kind: "default" } : { kind: "model", modelId: cardId };
}

function ModelCard({
  card,
  isSelected,
  selectionDisabled,
  onSelect,
}: Readonly<{
  card: ModelCardSpec;
  isSelected: boolean;
  selectionDisabled: boolean;
  onSelect: () => void;
}>) {
  const cardClasses = [
    classes.modelCard,
    isSelected ? classes.modelCardSelected : "",
    selectionDisabled ? classes.modelCardDisabled : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <label className={cardClasses}>
      <input
        type="radio"
        name="chat-model"
        value={card.id}
        checked={isSelected}
        aria-disabled={selectionDisabled || undefined}
        onChange={() => {
          if (selectionDisabled) {
            return;
          }
          onSelect();
        }}
        onClick={(event) => {
          if (selectionDisabled) {
            event.preventDefault();
          }
        }}
        className={classes.srOnly}
      />

      <div className={classes.cardContent}>
        <div className={classes.cardHeader}>
          <span className={classes.cardTitle}>{card.title}</span>
          {isSelected && <span className={classes.activeBadge}>ACTIVE</span>}
        </div>
        <span className={classes.cardSubtitle}>{card.identifier}</span>
        <span className={classes.cardDesc}>{card.description}</span>
      </div>
    </label>
  );
}

export default function ModelModal({ opened, onClose }: Readonly<ModelModalProps>) {
  const queryClient = useQueryClient();
  const setMyChatModelFn = useServerFn(setMyChatModel);
  const [feedback, setFeedback] = useState<FeedbackState>(null);

  const modelsQuery = useQuery({
    ...myChatModelsOptions(),
    enabled: opened,
  });

  const selectMutation = useMutation(
    createSelectModelMutationOptions(setMyChatModelFn, queryClient, setFeedback),
  );

  const isSaving = selectMutation.isPending;
  const selectionDisabled = isSaving || modelsQuery.isPending;
  const { data } = modelsQuery;
  const cards = data?.status === "ok" ? buildCards(data.models) : [];
  const selectedId = data?.status === "ok" ? (data.selection ?? DEFAULT_CARD_ID) : DEFAULT_CARD_ID;

  function handleSelect(cardId: string) {
    if (selectionDisabled) {
      return;
    }
    selectMutation.mutate(choiceFor(cardId));
  }

  function handleClose() {
    if (isSaving) {
      return;
    }
    setFeedback(null);
    onClose();
  }

  return (
    <Modal
      opened={opened}
      onClose={handleClose}
      title="CHAT MODEL"
      size="md"
      centered
      closeOnClickOutside={!isSaving}
      closeOnEscape={!isSaving}
      withCloseButton={!isSaving}
    >
      <Stack gap="md" aria-busy={isSaving || modelsQuery.isPending}>
        <p className={classes.description}>
          Pick the model your chats run on. Only models an administrator granted you appear here.
        </p>

        {modelsQuery.isPending && (
          <div className={classes.statusRow} role="status" aria-live="polite">
            <Loader size="xs" color="brand" />
            <span>Loading your chat models...</span>
          </div>
        )}

        {modelsQuery.isError && (
          <Alert
            color="red"
            role="alert"
            aria-live="assertive"
            title="Unable to load your chat models"
          >
            <Stack gap="xs">
              <span>Your granted models could not be loaded. Please try refreshing.</span>
              <div>
                <Button
                  type="button"
                  size="xs"
                  variant="default"
                  onClick={() => void modelsQuery.refetch()}
                >
                  RETRY
                </Button>
              </div>
            </Stack>
          </Alert>
        )}

        {(data?.status === "unauthenticated" || data?.status === "pending") && (
          <Alert role="alert" aria-live="assertive">
            Your account is not approved to pick a chat model.
          </Alert>
        )}

        <div role="radiogroup" aria-label="Chat model" className={classes.radioGroup}>
          {cards.map((card) => (
            <ModelCard
              key={card.id}
              card={card}
              isSelected={card.id === selectedId}
              selectionDisabled={selectionDisabled}
              onSelect={() => handleSelect(card.id)}
            />
          ))}
        </div>

        {feedback && (
          <Alert
            role={feedback.kind === "error" ? "alert" : "status"}
            aria-live={feedback.kind === "error" ? "assertive" : "polite"}
          >
            {feedback.message}
          </Alert>
        )}

        {isSaving && (
          <div className={classes.statusRow} role="status" aria-live="polite">
            <Loader size="xs" color="brand" />
            <span>Saving your chat model...</span>
          </div>
        )}

        <Group justify="flex-end">
          <Button
            type="button"
            variant="default"
            aria-disabled={isSaving || undefined}
            onClick={handleClose}
          >
            CLOSE
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
