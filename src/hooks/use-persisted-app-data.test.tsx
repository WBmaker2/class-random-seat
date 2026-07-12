import { act, createElement } from "react";
import { createRoot, Root } from "react-dom/client";
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createEmptyAppData } from "@/lib/app-data";
import {
  ClassroomRecord,
  Language,
  LocalAppData,
  PersistenceResult,
  SeatPlanRecord,
} from "@/lib/types";

import { usePersistedAppData } from "./use-persisted-app-data";

const testState = vi.hoisted(() => ({
  loadLocalAppDataMock: vi.fn<(language: "ko" | "en") => LocalAppData>(),
  saveLocalAppDataMock: vi.fn<(data: LocalAppData) => PersistenceResult>(),
  languageListeners: new Set<() => void>(),
  currentLanguage: "ko" as Language,
}));

function setMockLanguage(nextLanguage: Language) {
  testState.currentLanguage = nextLanguage;
  testState.languageListeners.forEach((listener) => listener());
}

vi.mock("@/components/providers", async () => {
  const React = await import("react");

  return {
    useLanguage() {
      const language = React.useSyncExternalStore(
        (listener) => {
          testState.languageListeners.add(listener);

          return () => {
            testState.languageListeners.delete(listener);
          };
        },
        () => testState.currentLanguage,
      );

      return {
        language,
        setLanguage: setMockLanguage,
      };
    },
  };
});

vi.mock("@/lib/local-app-data", () => ({
  LOCAL_APP_DATA_KEY: "class-random-seat-app-data",
  createLocalId: vi.fn(),
  loadLocalAppData: testState.loadLocalAppDataMock,
  saveLocalAppData: testState.saveLocalAppDataMock,
}));

function createClassroom(overrides: Partial<ClassroomRecord> = {}): ClassroomRecord {
  return {
    id: "class-alpha",
    name: "Alpha",
    memo: "",
    layoutTemplate: {
      rows: 4,
      pairsPerRow: 3,
    },
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function createSeatPlan(overrides: Partial<SeatPlanRecord> = {}): SeatPlanRecord {
  return {
    id: "seatplan-alpha",
    title: "Plan A",
    assignmentMode: "random",
    layoutTemplate: {
      rows: 4,
      pairsPerRow: 3,
    },
    seats: [],
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

type HookSnapshot = ReturnType<typeof usePersistedAppData> & {
  language: Language;
  setLanguage: (language: Language) => void;
};

function createPersistedAppData(language: "ko" | "en"): LocalAppData {
  return {
    version: 1,
    classes: [
      createClassroom({
        lastViewedSeatPlanId: "seatplan-alpha",
      }),
    ],
    studentsByClass: {
      "class-alpha": [],
    },
    seatPlansByClass: {
      "class-alpha": [createSeatPlan()],
    },
    preferences: {
      language,
      recentClassId: "class-alpha",
      timerMinutes: 5,
    },
  };
}

describe("usePersistedAppData", () => {
  let dom: JSDOM;
  let container: HTMLDivElement;
  let root: Root | null = null;
  let latestSnapshot: HookSnapshot | null = null;

  beforeEach(() => {
    dom = new JSDOM("<!doctype html><html><body></body></html>", {
      url: "http://localhost",
    });
    container = dom.window.document.createElement("div");
    dom.window.document.body.appendChild(container);

    vi.stubGlobal("window", dom.window);
    vi.stubGlobal("document", dom.window.document);
    vi.stubGlobal("navigator", dom.window.navigator);
    vi.stubGlobal("localStorage", dom.window.localStorage);
    vi.stubGlobal("HTMLElement", dom.window.HTMLElement);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

    testState.loadLocalAppDataMock.mockReset();
    testState.saveLocalAppDataMock.mockReset();
    testState.saveLocalAppDataMock.mockReturnValue({ ok: true, bytes: 0 });
    testState.languageListeners.clear();
    testState.currentLanguage = "ko";
    dom.window.localStorage.clear();
    dom.window.localStorage.setItem("class-random-seat-language", "ko");
    latestSnapshot = null;
    root = createRoot(container);
  });

  afterEach(() => {
    if (root) {
      act(() => {
        root?.unmount();
      });
      root = null;
    }
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("syncs hydrated language, preserves hydrated data until ready, and updates preferences on later language changes", async () => {
    vi.useFakeTimers();
    const persistedAppData = createPersistedAppData("en");
    testState.loadLocalAppDataMock.mockReturnValue(persistedAppData);

    function Harness() {
      const persisted = usePersistedAppData();

      latestSnapshot = {
        ...persisted,
        language: testState.currentLanguage,
        setLanguage: setMockLanguage,
      };

      return null;
    }

    await act(async () => {
      root.render(createElement(Harness));
    });

    expect(testState.loadLocalAppDataMock).toHaveBeenCalledWith("ko");
    expect(latestSnapshot?.ready).toBe(true);
    expect(latestSnapshot?.language).toBe("en");
    expect(latestSnapshot?.appData.preferences.language).toBe("en");
    expect(latestSnapshot?.selectedClassId).toBe("class-alpha");
    expect(latestSnapshot?.selectedSeatPlanId).toBe("seatplan-alpha");
    expect(testState.saveLocalAppDataMock).not.toHaveBeenCalled();
    expect(testState.saveLocalAppDataMock).not.toHaveBeenCalledWith(createEmptyAppData("ko"));

    await act(async () => {
      vi.advanceTimersByTime(200);
    });
    expect(testState.saveLocalAppDataMock).toHaveBeenCalledWith(persistedAppData);

    await act(async () => {
      latestSnapshot?.setLanguage("ko");
    });

    expect(latestSnapshot?.language).toBe("ko");
    expect(latestSnapshot?.appData.preferences.language).toBe("ko");
    await act(async () => {
      vi.advanceTimersByTime(200);
    });
    expect(testState.saveLocalAppDataMock).toHaveBeenLastCalledWith({
      ...persistedAppData,
      preferences: {
        ...persistedAppData.preferences,
        language: "ko",
      },
    });
  });

  it("writes once after debounce and does not duplicate it on pagehide or unmount", async () => {
    vi.useFakeTimers();
    const persistedAppData = createPersistedAppData("ko");
    testState.loadLocalAppDataMock.mockReturnValue(persistedAppData);

    function Harness() {
      const persisted = usePersistedAppData();

      latestSnapshot = {
        ...persisted,
        language: testState.currentLanguage,
        setLanguage: setMockLanguage,
      };

      return null;
    }

    await act(async () => {
      root.render(createElement(Harness));
    });

    expect(testState.saveLocalAppDataMock).not.toHaveBeenCalled();

    await act(async () => {
      vi.advanceTimersByTime(199);
    });
    expect(testState.saveLocalAppDataMock).not.toHaveBeenCalled();

    await act(async () => {
      vi.advanceTimersByTime(1);
    });
    expect(testState.saveLocalAppDataMock).toHaveBeenCalledTimes(1);
    expect(testState.saveLocalAppDataMock).toHaveBeenLastCalledWith(persistedAppData);

    await act(async () => {
      dom.window.dispatchEvent(new dom.window.Event("pagehide"));
    });
    expect(testState.saveLocalAppDataMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      root?.unmount();
    });
    root = null;

    expect(testState.saveLocalAppDataMock).toHaveBeenCalledTimes(1);
  });

  it("manually flushes the newest dirty state exactly once", async () => {
    vi.useFakeTimers();
    const persistedAppData = createPersistedAppData("ko");
    const latestData = {
      ...persistedAppData,
      preferences: {
        ...persistedAppData.preferences,
        recentClassId: undefined,
      },
    };
    testState.loadLocalAppDataMock.mockReturnValue(persistedAppData);

    function Harness() {
      const persisted = usePersistedAppData();
      latestSnapshot = {
        ...persisted,
        language: testState.currentLanguage,
        setLanguage: setMockLanguage,
      };

      return null;
    }

    await act(async () => {
      root.render(createElement(Harness));
    });
    await act(async () => {
      latestSnapshot?.setAppData(latestData);
    });
    await act(async () => {
      latestSnapshot?.flushPersistence();
    });

    expect(testState.saveLocalAppDataMock).toHaveBeenCalledTimes(1);
    expect(testState.saveLocalAppDataMock).toHaveBeenLastCalledWith(latestData);

    await act(async () => {
      vi.advanceTimersByTime(200);
      dom.window.dispatchEvent(new dom.window.Event("pagehide"));
      root?.unmount();
    });
    root = null;

    expect(testState.saveLocalAppDataMock).toHaveBeenCalledTimes(1);
  });

  it("exposes and clears persistence errors after a failed manual flush", async () => {
    vi.useFakeTimers();
    const persistedAppData = createPersistedAppData("ko");
    testState.loadLocalAppDataMock.mockReturnValue(persistedAppData);
    testState.saveLocalAppDataMock.mockReturnValue({ ok: false, code: "quota-exceeded" });

    function Harness() {
      const persisted = usePersistedAppData();
      latestSnapshot = {
        ...persisted,
        language: testState.currentLanguage,
        setLanguage: setMockLanguage,
      };

      return null;
    }

    await act(async () => {
      root.render(createElement(Harness));
    });
    await act(async () => {
      latestSnapshot?.flushPersistence();
    });

    expect(testState.saveLocalAppDataMock).toHaveBeenCalledTimes(1);
    expect(latestSnapshot?.persistenceError).toBe("quota-exceeded");

    await act(async () => {
      latestSnapshot?.clearPersistenceError();
    });
    expect(latestSnapshot?.persistenceError).toBeNull();
  });

  it("returns retry results so the UI can keep an accessible warning on failure", async () => {
    vi.useFakeTimers();
    const persistedAppData = createPersistedAppData("ko");
    testState.loadLocalAppDataMock.mockReturnValue(persistedAppData);
    testState.saveLocalAppDataMock.mockReturnValue({ ok: false, code: "storage-unavailable" });

    function Harness() {
      const persisted = usePersistedAppData();
      latestSnapshot = { ...persisted, language: testState.currentLanguage, setLanguage: setMockLanguage };
      return null;
    }

    await act(async () => {
      root.render(createElement(Harness));
    });
    let result: PersistenceResult | null | undefined;
    await act(async () => {
      result = latestSnapshot?.flushPersistence();
    });

    expect(result).toEqual({ ok: false, code: "storage-unavailable" });
    expect(latestSnapshot?.persistenceError).toBe("storage-unavailable");
  });

  it("reports a debounced selection save failure until a later retry succeeds", async () => {
    vi.useFakeTimers();
    const persistedAppData = createPersistedAppData("ko");
    testState.loadLocalAppDataMock.mockReturnValue(persistedAppData);
    testState.saveLocalAppDataMock.mockReturnValue({ ok: false, code: "storage-unavailable" });

    function Harness() {
      const persisted = usePersistedAppData();
      latestSnapshot = { ...persisted, language: testState.currentLanguage, setLanguage: setMockLanguage };
      return null;
    }

    await act(async () => {
      root.render(createElement(Harness));
    });
    await act(async () => {
      latestSnapshot?.setSelectedClassId("class-alpha");
      latestSnapshot?.setAppData((current) => ({
        ...current,
        preferences: { ...current.preferences, recentClassId: "class-alpha" },
      }));
      vi.advanceTimersByTime(200);
    });

    expect(latestSnapshot?.persistenceError).toBe("storage-unavailable");
    expect(latestSnapshot?.flushPersistence()).toEqual({ ok: false, code: "storage-unavailable" });

    testState.saveLocalAppDataMock.mockReturnValue({ ok: true, bytes: 10 });
    await act(async () => {
      expect(latestSnapshot?.flushPersistence()).toEqual({ ok: true, bytes: 10 });
    });
    expect(latestSnapshot?.persistenceError).toBeNull();
  });

  it("does not apply a critical update when immediate persistence fails, then applies it after retry succeeds", async () => {
    const persistedAppData = createPersistedAppData("ko");
    const nextData = {
      ...persistedAppData,
      classes: [...persistedAppData.classes, createClassroom({ id: "class-critical", name: "Critical" })],
      studentsByClass: { ...persistedAppData.studentsByClass, "class-critical": [] },
      seatPlansByClass: { ...persistedAppData.seatPlansByClass, "class-critical": [] },
    };
    testState.loadLocalAppDataMock.mockReturnValue(persistedAppData);
    testState.saveLocalAppDataMock.mockReturnValue({ ok: false, code: "quota-exceeded" });

    function Harness() {
      const persisted = usePersistedAppData();
      latestSnapshot = { ...persisted, language: testState.currentLanguage, setLanguage: setMockLanguage };
      return null;
    }

    await act(async () => {
      root.render(createElement(Harness));
    });
    let failedResult: PersistenceResult | undefined;
    await act(async () => {
      failedResult = latestSnapshot?.commitPersistedUpdate(() => nextData);
    });

    expect(failedResult).toEqual({ ok: false, code: "quota-exceeded" });
    expect(latestSnapshot?.appData).toEqual(persistedAppData);
    expect(latestSnapshot?.persistenceError).toBe("quota-exceeded");

    testState.saveLocalAppDataMock.mockReturnValue({ ok: true, bytes: 10 });
    let successfulResult: PersistenceResult | undefined;
    await act(async () => {
      successfulResult = latestSnapshot?.commitPersistedUpdate(() => nextData);
    });

    expect(successfulResult).toEqual({ ok: true, bytes: 10 });
    expect(latestSnapshot?.appData).toEqual(nextData);
    expect(latestSnapshot?.persistenceError).toBeNull();
  });
});
