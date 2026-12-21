import type { listChatModels } from "#vgclaw/lib/admin/server.ts";
import type { ChatModelStatus } from "#vgclaw/lib/db/schema.ts";
import { Alert, Button, Group, Loader, Stack, TextInput } from "@mantine/core";
import type { FormEvent } from "react";
import type { AdminFeedback } from "./admin-modal-actions.ts";
import classes from "./AdminModal.module.css";

type ChatModelsResult = Awaited<ReturnType<typeof listChatModels>>;
type CatalogModel = Extract<ChatModelsResult, { status: "ok" }>["models"][number];

type AdminModalCatalogSectionProps = {
  isPending: boolean;
  isError: boolean;
  error: unknown;
  isFetching: boolean;
  modelsData: ChatModelsResult | undefined;
  addOpenrouterId: string;
  addDisplayName: string;
  isAdding: boolean;
  statusBusyModelId: string | null;
  feedback: AdminFeedback;
  onOpenrouterIdChange: (value: string) => void;
  onDisplayNameChange: (value: string) => void;
  onAddModel: (event: FormEvent<HTMLFormElement>) => void;
  onSetStatus: (modelId: string, status: ChatModelStatus, label: string) => void;
  onRefresh: () => void;
};

function CatalogFeedbackAlert({ feedback }: Readonly<{ feedback: AdminFeedback }>) {
  if (feedback === null) {
    return null;
  }

  return (
    <Alert
      className={feedback.kind === "success" ? classes.successAlert : undefined}
      role={feedback.kind === "error" ? "alert" : "status"}
      aria-live={feedback.kind === "error" ? "assertive" : "polite"}
    >
      {feedback.message}
    </Alert>
  );
}

function StatusControls({
  model,
  isDisabled,
  onSetStatus,
}: Readonly<{
  model: CatalogModel;
  isDisabled: boolean;
  onSetStatus: AdminModalCatalogSectionProps["onSetStatus"];
}>) {
  const disable = () => onSetStatus(model.id, "disabled", model.displayName);
  const remove = () => onSetStatus(model.id, "removed", model.displayName);
  const restore = () => onSetStatus(model.id, "active", model.displayName);

  if (model.status === "removed") {
    return (
      <Button type="button" size="xs" variant="default" disabled={isDisabled} onClick={restore}>
        RESTORE
      </Button>
    );
  }

  return (
    <Group gap="xs">
      {model.status === "active" ? (
        <Button type="button" size="xs" variant="default" disabled={isDisabled} onClick={disable}>
          DISABLE
        </Button>
      ) : (
        <Button type="button" size="xs" variant="default" disabled={isDisabled} onClick={restore}>
          RESTORE
        </Button>
      )}
      <Button type="button" size="xs" color="red" disabled={isDisabled} onClick={remove}>
        REMOVE
      </Button>
    </Group>
  );
}

function CatalogRows({
  models,
  statusBusyModelId,
  onSetStatus,
}: Readonly<{
  models: CatalogModel[];
  statusBusyModelId: string | null;
  onSetStatus: AdminModalCatalogSectionProps["onSetStatus"];
}>) {
  if (models.length === 0) {
    return (
      <div className={classes.emptyState} role="status">
        No models are in the catalog yet. Add one below.
      </div>
    );
  }

  return (
    <div className={classes.pendingList} aria-busy={statusBusyModelId !== null}>
      {models.map((model) => (
        <div key={model.id} className={classes.pendingRow}>
          <div className={classes.userInfo}>
            <span className={classes.userName}>{model.displayName}</span>
            <span className={classes.userDiscord}>
              {model.openrouterId} — {model.status.toUpperCase()}
            </span>
          </div>
          <StatusControls
            model={model}
            isDisabled={statusBusyModelId !== null}
            onSetStatus={onSetStatus}
          />
        </div>
      ))}
    </div>
  );
}

function AddModelForm({
  addOpenrouterId,
  addDisplayName,
  isAdding,
  onOpenrouterIdChange,
  onDisplayNameChange,
  onAddModel,
}: Readonly<{
  addOpenrouterId: string;
  addDisplayName: string;
  isAdding: boolean;
  onOpenrouterIdChange: (value: string) => void;
  onDisplayNameChange: (value: string) => void;
  onAddModel: (event: FormEvent<HTMLFormElement>) => void;
}>) {
  return (
    <form onSubmit={onAddModel} aria-busy={isAdding}>
      <Stack gap="sm">
        <TextInput
          label="OpenRouter identifier"
          placeholder="e.g. openai/gpt-6-astra"
          value={addOpenrouterId}
          onChange={(event) => onOpenrouterIdChange(event.currentTarget.value)}
          disabled={isAdding}
          autoComplete="off"
          description="Free text copied from OpenRouter's model page. A typo surfaces as an OpenRouter error at chat time."
        />
        <TextInput
          label="Display name"
          placeholder="e.g. GPT-6 Astra"
          value={addDisplayName}
          onChange={(event) => onDisplayNameChange(event.currentTarget.value)}
          disabled={isAdding}
          autoComplete="off"
        />
        <Button
          type="submit"
          variant="default"
          loading={isAdding}
          disabled={
            isAdding || addOpenrouterId.trim().length === 0 || addDisplayName.trim().length === 0
          }
        >
          {isAdding ? "ADDING..." : "ADD MODEL"}
        </Button>
      </Stack>
    </form>
  );
}

export default function AdminModalCatalogSection({
  isPending,
  isError,
  error,
  isFetching,
  modelsData,
  addOpenrouterId,
  addDisplayName,
  isAdding,
  statusBusyModelId,
  feedback,
  onOpenrouterIdChange,
  onDisplayNameChange,
  onAddModel,
  onSetStatus,
  onRefresh,
}: Readonly<AdminModalCatalogSectionProps>) {
  function renderCatalog() {
    if (isPending) {
      return (
        <div className={classes.loadingState} role="status" aria-live="polite">
          <Loader size="xs" color="brand" />
          <span>Loading the model catalog...</span>
        </div>
      );
    }
    if (isError) {
      return (
        <Alert role="alert" aria-live="assertive">
          {error instanceof Error
            ? error.message
            : "Unable to load the model catalog. Please try refreshing."}
        </Alert>
      );
    }
    if (modelsData?.status === "forbidden") {
      return (
        <Alert role="alert" aria-live="assertive">
          You do not have admin permission to view the model catalog.
        </Alert>
      );
    }
    if (modelsData?.status !== "ok") {
      return null;
    }
    return (
      <CatalogRows
        models={modelsData.models}
        statusBusyModelId={statusBusyModelId}
        onSetStatus={onSetStatus}
      />
    );
  }

  return (
    <section className={classes.section} aria-labelledby="admin-catalog-heading">
      <div className={classes.sectionHeader}>
        <h2 id="admin-catalog-heading" className={classes.sectionTitle}>
          MODEL CATALOG
        </h2>
        <Button
          type="button"
          variant="default"
          size="xs"
          loading={isFetching}
          disabled={isFetching || isAdding || statusBusyModelId !== null}
          onClick={onRefresh}
        >
          REFRESH
        </Button>
      </div>

      <CatalogFeedbackAlert feedback={feedback} />

      {renderCatalog()}

      <AddModelForm
        addOpenrouterId={addOpenrouterId}
        addDisplayName={addDisplayName}
        isAdding={isAdding}
        onOpenrouterIdChange={onOpenrouterIdChange}
        onDisplayNameChange={onDisplayNameChange}
        onAddModel={onAddModel}
      />
    </section>
  );
}
