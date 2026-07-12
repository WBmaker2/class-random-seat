"use client";

import { Dispatch, SetStateAction, useEffect, useRef, useState } from "react";
import { useLanguage } from "@/components/providers";
import { createEmptyAppData, deriveInitialSelection } from "@/lib/app-data";
import { loadLocalAppData, saveLocalAppData } from "@/lib/local-app-data";
import { Language, LocalAppData, PersistenceErrorCode, PersistenceResult } from "@/lib/types";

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
  flushPersistence: () => PersistenceResult | null;
  commitPersistedUpdate: (updater: (current: LocalAppData) => LocalAppData) => PersistenceResult;
};

export function usePersistedAppData(): UsePersistedAppDataResult {
  const { language, setLanguage } = useLanguage();
  const [appData, setRawAppData] = useState<LocalAppData>(() => createEmptyAppData(language));
  const [ready, setReady] = useState(false);
  const [selectedClassId, setSelectedClassId] = useState("");
  const [selectedSeatPlanId, setSelectedSeatPlanId] = useState("");
  const [persistenceError, setPersistenceError] = useState<PersistenceErrorCode | null>(null);
  const pendingHydratedLanguageRef = useRef<Language | null>(null);
  const appDataRef = useRef(appData);
  const readyRef = useRef(ready);
  const persistenceTimerRef = useRef<number | null>(null);
  const hasUnsavedDataRef = useRef(false);
  const skipNextPersistenceRef = useRef(false);
  const flushPersistenceRef = useRef<() => PersistenceResult | null>(() => null);

  const setAppData: Dispatch<SetStateAction<LocalAppData>> = (nextAppData) => {
    setRawAppData((current) => {
      const resolved =
        typeof nextAppData === "function"
          ? (nextAppData as (previous: LocalAppData) => LocalAppData)(current)
          : nextAppData;

      appDataRef.current = resolved;
      return resolved;
    });
  };

  const flushPersistence = () => {
    return flushPersistenceRef.current();
  };

  const persistImmediately = (data: LocalAppData): PersistenceResult => {
    if (persistenceTimerRef.current !== null && typeof window !== "undefined") {
      window.clearTimeout(persistenceTimerRef.current);
      persistenceTimerRef.current = null;
    }

    const result = saveLocalAppData(data);
    setPersistenceError(result.ok ? null : result.code);
    hasUnsavedDataRef.current = !result.ok;

    return result;
  };

  const commitPersistedUpdate = (
    updater: (current: LocalAppData) => LocalAppData,
  ): PersistenceResult => {
    const nextData = updater(appDataRef.current);
    const result = persistImmediately(nextData);

    if (!result.ok) {
      return result;
    }

    skipNextPersistenceRef.current = true;
    appDataRef.current = nextData;
    setRawAppData(nextData);
    return result;
  };

  const clearPersistenceError = () => {
    setPersistenceError(null);
  };

  useEffect(() => {
    appDataRef.current = appData;
    readyRef.current = ready;
    flushPersistenceRef.current = () => {
      if (!readyRef.current || !hasUnsavedDataRef.current) {
        return null;
      }

      return persistImmediately(appDataRef.current);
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
    setAppData(loadedData);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- The persisted selection must be derived with the hydrated data.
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

    if (skipNextPersistenceRef.current) {
      skipNextPersistenceRef.current = false;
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
    commitPersistedUpdate,
  };
}
