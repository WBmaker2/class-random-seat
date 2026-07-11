"use client";

import { Dispatch, SetStateAction, useEffect, useRef, useState } from "react";
import { useLanguage } from "@/components/providers";
import { createEmptyAppData, deriveInitialSelection } from "@/lib/app-data";
import { loadLocalAppData, saveLocalAppData } from "@/lib/local-app-data";
import { Language, LocalAppData, PersistenceErrorCode } from "@/lib/types";

type UsePersistedAppDataResult = {
  appData: LocalAppData;
  setAppData: Dispatch<SetStateAction<LocalAppData>>;
  ready: boolean;
  selectedClassId: string;
  setSelectedClassId: Dispatch<SetStateAction<string>>;
  selectedSeatPlanId: string;
  setSelectedSeatPlanId: Dispatch<SetStateAction<string>>;
  applyDerivedSelection: (nextAppData: LocalAppData) => void;
  persistenceError: PersistenceErrorCode | null;
  clearPersistenceError: () => void;
  flushPersistence: () => void;
};

export function usePersistedAppData(): UsePersistedAppDataResult {
  const { language, setLanguage } = useLanguage();
  const [appData, setAppData] = useState<LocalAppData>(() => createEmptyAppData(language));
  const [ready, setReady] = useState(false);
  const [selectedClassId, setSelectedClassId] = useState("");
  const [selectedSeatPlanId, setSelectedSeatPlanId] = useState("");
  const [persistenceError, setPersistenceError] = useState<PersistenceErrorCode | null>(null);
  const pendingHydratedLanguageRef = useRef<Language | null>(null);
  const appDataRef = useRef(appData);
  const readyRef = useRef(ready);
  const persistenceTimerRef = useRef<number | null>(null);
  const hasUnsavedDataRef = useRef(false);
  const flushPersistenceRef = useRef<() => void>(() => {});

  const flushPersistence = () => {
    flushPersistenceRef.current();
  };

  const clearPersistenceError = () => {
    setPersistenceError(null);
  };

  useEffect(() => {
    appDataRef.current = appData;
    readyRef.current = ready;
    flushPersistenceRef.current = () => {
      if (!readyRef.current || !hasUnsavedDataRef.current) {
        return;
      }

      if (persistenceTimerRef.current !== null && typeof window !== "undefined") {
        window.clearTimeout(persistenceTimerRef.current);
        persistenceTimerRef.current = null;
      }

      const result = saveLocalAppData(appDataRef.current);
      setPersistenceError(result.ok ? null : result.code);

      if (result.ok) {
        hasUnsavedDataRef.current = false;
      }
    };
  }, [appData, ready]);
  const applyDerivedSelection = (nextAppData: LocalAppData) => {
    const selection = deriveInitialSelection(nextAppData);

    setSelectedClassId(selection.selectedClassId);
    setSelectedSeatPlanId(selection.selectedSeatPlanId);
  };

  useEffect(() => {
    if (ready) {
      return;
    }

    const loadedData = loadLocalAppData(language);
    pendingHydratedLanguageRef.current = loadedData.preferences.language;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Local storage hydration must replace the server-safe empty data after mount.
    setAppData(loadedData);
    applyDerivedSelection(loadedData);

    if (loadedData.preferences.language !== language) {
      setLanguage(loadedData.preferences.language);
    }

    setReady(true);
  }, [language, ready, setLanguage]);

  useEffect(() => {
    if (!ready) {
      return;
    }

    hasUnsavedDataRef.current = true;
    const timer = window.setTimeout(() => {
      if (persistenceTimerRef.current === timer) {
        persistenceTimerRef.current = null;
      }
      flushPersistenceRef.current();
    }, 200);
    persistenceTimerRef.current = timer;

    return () => {
      if (persistenceTimerRef.current === timer) {
        window.clearTimeout(timer);
        persistenceTimerRef.current = null;
      }
    };
  }, [appData, ready]);

  useEffect(() => {
    if (!ready) {
      return;
    }

    const handlePageHide = () => {
      flushPersistenceRef.current();
    };

    window.addEventListener("pagehide", handlePageHide);

    return () => {
      window.removeEventListener("pagehide", handlePageHide);
    };
  }, [ready]);

  useEffect(() => {
    if (!ready) {
      return;
    }

    return () => {
      flushPersistenceRef.current();
    };
  }, [ready]);

  useEffect(() => {
    if (!ready) {
      return;
    }

    if (pendingHydratedLanguageRef.current && pendingHydratedLanguageRef.current !== language) {
      return;
    }

    pendingHydratedLanguageRef.current = null;

    if (appData.preferences.language === language) {
      return;
    }

    // eslint-disable-next-line react-hooks/set-state-in-effect -- A language change must be persisted after hydration without overwriting the hydrated payload.
    setAppData((current) => {
      if (current.preferences.language === language) {
        return current;
      }

      return {
        ...current,
        preferences: {
          ...current.preferences,
          language,
        },
      };
    });
  }, [appData.preferences.language, language, ready]);

  return {
    appData,
    setAppData,
    ready,
    selectedClassId,
    setSelectedClassId,
    selectedSeatPlanId,
    setSelectedSeatPlanId,
    applyDerivedSelection,
    persistenceError,
    clearPersistenceError,
    flushPersistence,
  };
}
