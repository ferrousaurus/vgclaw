import { themes, type ThemeId } from "#vgclaw/lib/themes.ts";
import { Alert, Button, Group, Loader, Modal, Stack } from "@mantine/core";
import classes from "./ThemeModal.module.css";
import { useTheme } from "./ThemeProvider.tsx";

export type ThemeModalProps = {
  opened: boolean;
  onClose: () => void;
};

export default function ThemeModal({ opened, onClose }: Readonly<ThemeModalProps>) {
  const {
    theme,
    isLoadingPreference,
    isPreferenceReady,
    isSaving,
    loadError,
    saveError,
    selectTheme,
    retryLoad,
    clearSaveError,
  } = useTheme();

  const selectionDisabled = !isPreferenceReady || isSaving;

  function handleClose() {
    if (isSaving) {
      return;
    }
    clearSaveError();
    onClose();
  }

  async function handleSelect(nextTheme: ThemeId) {
    if (selectionDisabled) {
      return;
    }
    await selectTheme(nextTheme);
  }

  return (
    <Modal
      opened={opened}
      onClose={handleClose}
      title="DISPLAY THEME"
      size="md"
      centered
      closeOnClickOutside={!isSaving}
      closeOnEscape={!isSaving}
      withCloseButton
      closeButtonProps={{
        "aria-disabled": isSaving || undefined,
      }}
    >
      <Stack gap="md" aria-busy={isSaving || isLoadingPreference}>
        <p className={classes.description}>
          Choose your interface style. Your preference is saved to your account across devices.
        </p>

        {isLoadingPreference && (
          <div className={classes.statusRow} role="status" aria-live="polite">
            <Loader size="xs" color="brand" />
            <span>Loading your saved theme preference...</span>
          </div>
        )}

        {loadError && (
          <Alert color="red" role="alert" aria-live="assertive" title="Unable to load theme">
            <Stack gap="xs">
              <span>{loadError}</span>
              <div>
                <Button type="button" size="xs" variant="default" onClick={() => void retryLoad()}>
                  RETRY
                </Button>
              </div>
            </Stack>
          </Alert>
        )}

        {saveError && (
          <Alert color="red" role="alert" aria-live="assertive" title="Unable to save theme">
            {saveError}
          </Alert>
        )}

        <div role="radiogroup" aria-label="Interface theme" className={classes.radioGroup}>
          {themes.map((item) => {
            const isSelected = theme === item.id;
            const cardClasses = [
              classes.themeCard,
              isSelected ? classes.themeCardSelected : "",
              selectionDisabled ? classes.themeCardDisabled : "",
            ]
              .filter(Boolean)
              .join(" ");

            return (
              <label key={item.id} className={cardClasses}>
                <input
                  type="radio"
                  name="ui-theme"
                  value={item.id}
                  checked={isSelected}
                  aria-disabled={selectionDisabled || undefined}
                  onChange={() => {
                    if (selectionDisabled) {
                      return;
                    }
                    void handleSelect(item.id);
                  }}
                  onClick={(event) => {
                    if (selectionDisabled) {
                      event.preventDefault();
                    }
                  }}
                  className={classes.srOnly}
                />

                <div className={classes.previewStage} data-theme={item.id} aria-hidden="true">
                  <div className={classes.previewBar}>
                    <span>VGCLAW</span>
                    <span className={classes.previewDot} />
                  </div>
                  <div className={classes.previewBox}>
                    <span>
                      <span className={classes.previewCursor}>▶</span>
                      PARTY
                    </span>
                    <span>6/6</span>
                  </div>
                  <span className={classes.previewButton}>OK</span>
                </div>

                <div className={classes.cardContent}>
                  <div className={classes.cardHeader}>
                    <span className={classes.cardTitle}>{item.label}</span>
                    {isSelected && <span className={classes.activeBadge}>ACTIVE</span>}
                  </div>
                  <span className={classes.cardSubtitle}>{item.subtitle}</span>
                  <span className={classes.cardDesc}>{item.description}</span>
                </div>
              </label>
            );
          })}
        </div>

        {isSaving && (
          <div className={classes.statusRow} role="status" aria-live="polite">
            <Loader size="xs" color="brand" />
            <span>Saving theme preference...</span>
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
