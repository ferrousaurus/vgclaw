import { useEffect, useRef, useState } from "react";

// Notes ride the same half-second cadence the autosave debounce uses, so a
// typing burst costs one commit instead of one commit per keystroke.
const commitDebounceMs = 500;

/**
 * Local echo state for a text field whose committed value lives high in the
 * editor tree (the autosave roster or team description). Keystrokes re-render
 * this component only; the commit climbs to the owner after a short idle, on
 * blur, or on close, so typing does not re-render the whole editor per
 * keystroke.
 *
 * External `value` changes (advisor suggestions, species replacement, import)
 * win over uncommitted typing, matching the fully controlled field this hook
 * replaced.
 */
export function useDebouncedDraft(
  value: string,
  onCommit: (next: string) => void,
): Readonly<{
  draft: string;
  handleDraftChange: (next: string) => void;
  flushDraft: () => void;
}> {
  const [draft, setDraft] = useState<string>(() => value);
  const [adoptedValue, setAdoptedValue] = useState(value);
  const [lastCommitted, setLastCommitted] = useState(value);
  // The debounce timer must run the newest closure, not the render that
  // scheduled it; an every-render refresh keeps it current (the same pattern
  // as flushSaveRef in use-team-save.ts).
  const flushDraftRef = useRef<() => void>(() => {});
  const commitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Adopt external value changes during render, React's documented
  // replacement for set-state-in-effect. Our own commit arriving through
  // props keeps the draft; anything else is an external change and wins over
  // uncommitted typing. The pending commit, if one is scheduled, later finds
  // draft equal to last-committed and no-ops, so adoption needs no timer
  // work here — render must stay side-effect free.
  if (value !== adoptedValue) {
    setAdoptedValue(value);
    if (value !== lastCommitted) {
      setLastCommitted(value);
      setDraft(value);
    }
  }

  /** Commit the draft now, if it holds anything uncommitted. */
  function flushDraft() {
    if (commitTimerRef.current !== null) {
      clearTimeout(commitTimerRef.current);
      commitTimerRef.current = null;
    }
    if (draft !== lastCommitted) {
      setLastCommitted(draft);
      onCommit(draft);
    }
  }

  function handleDraftChange(next: string) {
    setDraft(next);
    if (commitTimerRef.current !== null) {
      clearTimeout(commitTimerRef.current);
    }
    commitTimerRef.current = setTimeout(() => {
      commitTimerRef.current = null;
      flushDraftRef.current();
    }, commitDebounceMs);
  }

  useEffect(() => {
    flushDraftRef.current = flushDraft;
  });

  // No commit on unmount: a state update during unmount is dropped anyway,
  // blur and close carry the last keystrokes, and committing here could
  // resurrect notes that a species replacement just cleared.
  useEffect(
    () => () => {
      if (commitTimerRef.current !== null) {
        clearTimeout(commitTimerRef.current);
        commitTimerRef.current = null;
      }
    },
    [],
  );

  return { draft, handleDraftChange, flushDraft };
}
