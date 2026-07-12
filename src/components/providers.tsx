"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { readLanguagePreference, saveLanguagePreference } from "@/lib/local-app-data";
import { Language } from "@/lib/types";

interface LanguageContextValue {
  language: Language;
  setLanguage: (language: Language) => void;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function AppProviders({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<Language>("ko");

  useEffect(() => {
    const savedLanguage = readLanguagePreference();

    if (savedLanguage === "ko" || savedLanguage === "en") {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Browser storage is intentionally applied only after hydration to prevent an SSR/client mismatch.
      setLanguageState(savedLanguage);
    }
  }, []);

  const setLanguage = useCallback((nextLanguage: Language) => {
    setLanguageState(nextLanguage);
    saveLanguagePreference(nextLanguage);
    if (typeof document !== "undefined") {
      document.documentElement.lang = nextLanguage;
    }
  }, []);

  const value = useMemo(
    () => ({
      language,
      setLanguage,
    }),
    [language, setLanguage],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  const context = useContext(LanguageContext);

  if (!context) {
    throw new Error("useLanguage must be used inside AppProviders");
  }

  return context;
}
