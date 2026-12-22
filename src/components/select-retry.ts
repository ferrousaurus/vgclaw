import type { KeyboardEvent } from "react";

export const SELECT_ERROR_PLACEHOLDER = "Couldn't load options — tap to retry";

export function getSelectRetryHandlers(retry: () => void) {
  return {
    onClick: () => retry(),
    onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => {
      if (event.key === "Enter") {
        retry();
      }
    },
  };
}
