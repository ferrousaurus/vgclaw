import { authClient } from "#vgclaw/lib/auth-client.ts";
import { queryKeyRoots, queryKeys } from "#vgclaw/lib/query-keys.ts";
import { getThemePreference, setThemePreference } from "#vgclaw/lib/theme/server.ts";
import {
  DEFAULT_THEME_ID,
  getThemeDefinition,
  parseThemeId,
  type ThemeId,
} from "#vgclaw/lib/themes.ts";
import { createTheme, MantineProvider } from "@mantine/core";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PropsWithChildren,
} from "react";

export type ThemeContextValue = {
  theme: ThemeId;
  isSignedIn: boolean;
  isLoadingPreference: boolean;
  isPreferenceReady: boolean;
  isSaving: boolean;
  loadError: string | null;
  saveError: string | null;
  selectTheme: (nextTheme: ThemeId) => Promise<boolean>;
  retryLoad: () => Promise<void>;
  clearSaveError: () => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

function getThemeLoadError(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return "Unable to load your theme preference.";
}

function buildMantineTheme(activeTheme: ThemeId) {
  const def = getThemeDefinition(activeTheme);
  return createTheme({
    fontFamily: def.fontFamily,
    headings: { fontFamily: def.fontFamily },
    defaultRadius: 0,
    cursorType: "pointer",
    primaryColor: "brand",
    colors: {
      brand: def.mantineColors,
    },
  });
}

type SaveThemeSelectionOptions = {
  nextTheme: ThemeId;
  userId: string;
  activeTheme: ThemeId;
  isPreferenceReady: boolean;
  isSaveInFlightRef: { current: boolean };
  isMountedRef: { current: boolean };
  mutationEpochRef: { current: number };
  queryClient: QueryClient;
  saveThemeMutation: { mutateAsync: (theme: ThemeId) => Promise<ThemeId> };
  setSaveError: (value: string | null) => void;
  setOptimisticTheme: (theme: ThemeId | null) => void;
};

async function saveThemeSelection({
  nextTheme,
  userId,
  activeTheme,
  isPreferenceReady,
  isSaveInFlightRef,
  isMountedRef,
  mutationEpochRef,
  queryClient,
  saveThemeMutation,
  setSaveError,
  setOptimisticTheme,
}: SaveThemeSelectionOptions): Promise<boolean> {
  if (!isPreferenceReady || isSaveInFlightRef.current) {
    return false;
  }

  if (nextTheme === activeTheme) {
    setSaveError(null);
    return true;
  }

  const themeKey = queryKeys.themePreference(userId);
  mutationEpochRef.current += 1;
  setSaveError(null);
  setOptimisticTheme(nextTheme);
  isSaveInFlightRef.current = true;

  // Cancel any in-flight preference GET so an older read cannot overwrite our write
  await queryClient.cancelQueries({ queryKey: themeKey });

  try {
    const confirmedTheme = await saveThemeMutation.mutateAsync(nextTheme);

    if (!isMountedRef.current) {
      return false;
    }

    queryClient.setQueryData(themeKey, { theme: confirmedTheme });
    setOptimisticTheme(null);
    return true;
  } catch (error) {
    if (!isMountedRef.current) {
      return false;
    }

    setOptimisticTheme(null);
    setSaveError(
      error instanceof Error ? error.message : "Unable to save theme preference. Please try again.",
    );
    return false;
  } finally {
    isSaveInFlightRef.current = false;
  }
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }
  return ctx;
}

export type ThemeProviderProps = PropsWithChildren<{
  getPreference?: () => Promise<{ theme: ThemeId }>;
  setPreference?: (input: { data: { theme: ThemeId } }) => Promise<{ theme: ThemeId }>;
  initialTheme?: ThemeId;
  sessionOverride?: {
    userId: string | null;
    isPending?: boolean;
  };
}>;

type ThemeAccountScopeProps = PropsWithChildren<{
  userId: string | null;
  isSessionPending: boolean;
  initialTheme?: ThemeId;
  fetchThemePreference: () => Promise<{ theme: ThemeId }>;
  saveThemePreference: (input: { data: { theme: ThemeId } }) => Promise<{ theme: ThemeId }>;
}>;

function ThemeAccountScope({
  children,
  userId,
  isSessionPending,
  initialTheme,
  fetchThemePreference,
  saveThemePreference,
}: Readonly<ThemeAccountScopeProps>) {
  const queryClient = useQueryClient();
  const isMountedRef = useRef(true);
  const isSaveInFlightRef = useRef(false);
  const mutationEpochRef = useRef(0);

  const [optimisticTheme, setOptimisticTheme] = useState<ThemeId | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const isSignedIn = !isSessionPending && userId !== null;

  const themeQueryKey = userId ? queryKeys.themePreference(userId) : queryKeyRoots.themePreference;

  const saveThemeMutation = useMutation({
    mutationFn: async (theme: ThemeId) => {
      const saved = await saveThemePreference({ data: { theme } });
      return parseThemeId(saved.theme);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: themeQueryKey });
    },
  });

  const isSaving = saveThemeMutation.isPending;

  const themeQuery = useQuery({
    queryKey: themeQueryKey,
    queryFn: async ({ signal }) => {
      const readEpoch = mutationEpochRef.current;
      const result = await fetchThemePreference();
      if (signal.aborted || mutationEpochRef.current !== readEpoch) {
        throw new DOMException("Superseded by newer theme write", "AbortError");
      }
      return result;
    },
    enabled: isSignedIn && !isSaving,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: 1,
  });

  const isLoadingPreference =
    isSignedIn && themeQuery.isPending && !themeQuery.isError && !themeQuery.isSuccess;
  const isPreferenceReady = isSignedIn && themeQuery.isSuccess;

  const persistedTheme: ThemeId =
    isSignedIn && themeQuery.isSuccess
      ? parseThemeId(themeQuery.data.theme)
      : (initialTheme ?? DEFAULT_THEME_ID);

  const activeTheme: ThemeId = isSignedIn && optimisticTheme ? optimisticTheme : persistedTheme;

  const loadError = isSignedIn && themeQuery.isError ? getThemeLoadError(themeQuery.error) : null;

  // Apply data-theme to <html> after hydration so SSR HTML stays consistent
  useEffect(() => {
    if (typeof document === "undefined") {
      return;
    }
    document.documentElement.dataset.theme = activeTheme;
  }, [activeTheme]);

  const clearSaveError = useCallback(() => {
    setSaveError(null);
  }, []);

  const retryLoad = useCallback(async () => {
    if (!isSignedIn) {
      return;
    }
    await themeQuery.refetch();
  }, [isSignedIn, themeQuery]);

  const selectTheme = useCallback(
    (nextTheme: ThemeId): Promise<boolean> => {
      if (!userId) {
        return Promise.resolve(false);
      }

      return saveThemeSelection({
        nextTheme,
        userId,
        activeTheme,
        isPreferenceReady,
        isSaveInFlightRef,
        isMountedRef,
        mutationEpochRef,
        queryClient,
        saveThemeMutation,
        setSaveError,
        setOptimisticTheme,
      });
    },
    [activeTheme, isPreferenceReady, queryClient, saveThemeMutation, userId],
  );

  const mantineTheme = useMemo(() => buildMantineTheme(activeTheme), [activeTheme]);

  const contextValue = useMemo<ThemeContextValue>(
    () => ({
      theme: activeTheme,
      isSignedIn,
      isLoadingPreference,
      isPreferenceReady,
      isSaving,
      loadError,
      saveError,
      selectTheme,
      retryLoad,
      clearSaveError,
    }),
    [
      activeTheme,
      clearSaveError,
      isLoadingPreference,
      isPreferenceReady,
      isSaving,
      isSignedIn,
      loadError,
      retryLoad,
      saveError,
      selectTheme,
    ],
  );

  return (
    <ThemeContext.Provider value={contextValue}>
      <MantineProvider theme={mantineTheme}>{children}</MantineProvider>
    </ThemeContext.Provider>
  );
}

export default function ThemeProvider({
  children,
  getPreference,
  setPreference,
  initialTheme,
  sessionOverride,
}: Readonly<ThemeProviderProps>) {
  const sessionResult = authClient.useSession();
  const serverGetTheme = useServerFn(getThemePreference);
  const serverSetTheme = useServerFn(setThemePreference);

  const fetchThemePreference = getPreference ?? serverGetTheme;
  const saveThemePreference = setPreference ?? serverSetTheme;

  const isSessionPending = sessionOverride
    ? Boolean(sessionOverride.isPending)
    : sessionResult.isPending;
  const userId = sessionOverride ? sessionOverride.userId : (sessionResult.data?.user?.id ?? null);

  return (
    <ThemeAccountScope
      key={userId ?? "anon"}
      userId={userId}
      isSessionPending={isSessionPending}
      initialTheme={initialTheme}
      fetchThemePreference={fetchThemePreference}
      saveThemePreference={saveThemePreference}
    >
      {children}
    </ThemeAccountScope>
  );
}
