import { act, createElement } from "react";
import { createRoot, Root } from "react-dom/client";
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useClassroomTimer } from "./use-classroom-timer";

type TimerSnapshot = ReturnType<typeof useClassroomTimer>;

describe("useClassroomTimer", () => {
  let dom: JSDOM;
  let container: HTMLDivElement;
  let root: Root | null = null;
  let latestSnapshot: TimerSnapshot | null = null;

  beforeEach(() => {
    dom = new JSDOM("<!doctype html><html><body></body></html>", {
      url: "http://localhost",
    });
    container = dom.window.document.createElement("div");
    dom.window.document.body.appendChild(container);

    vi.stubGlobal("window", dom.window);
    vi.stubGlobal("document", dom.window.document);
    vi.stubGlobal("navigator", dom.window.navigator);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-11T12:00:00Z"));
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

  async function renderTimer(options: Parameters<typeof useClassroomTimer>[0]) {
    function Harness() {
      latestSnapshot = useClassroomTimer(options);
      return null;
    }

    await act(async () => {
      root?.render(createElement(Harness));
    });
  }

  it("initializes from the configured minute value", async () => {
    await renderTimer({ initialMinutes: 5 });

    expect(latestSnapshot).toMatchObject({
      minutes: 5,
      remainingSeconds: 300,
      running: false,
      done: false,
    });
  });

  it("adopts a hydrated configured duration before the timer is started", async () => {
    let options = { initialMinutes: 5 };

    function Harness() {
      latestSnapshot = useClassroomTimer(options);
      return null;
    }

    await act(async () => {
      root?.render(createElement(Harness));
    });

    options = { initialMinutes: 10 };
    await act(async () => {
      root?.render(createElement(Harness));
    });

    expect(latestSnapshot).toMatchObject({ minutes: 10, remainingSeconds: 600 });
  });

  it("derives remaining time from Date.now instead of interval count", async () => {
    await renderTimer({ initialMinutes: 5 });

    act(() => {
      latestSnapshot?.start();
    });
    act(() => {
      vi.setSystemTime(new Date("2026-07-11T12:02:05Z"));
      vi.advanceTimersByTime(1000);
    });

    expect(latestSnapshot?.remainingSeconds).toBe(174);
  });

  it("preserves the exact remaining time across pause and resume", async () => {
    await renderTimer({ initialMinutes: 5 });

    act(() => {
      latestSnapshot?.start();
      vi.advanceTimersByTime(127_000);
      latestSnapshot?.pause();
    });
    expect(latestSnapshot).toMatchObject({ remainingSeconds: 173, running: false });

    act(() => {
      vi.advanceTimersByTime(60_000);
      latestSnapshot?.start();
    });
    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    expect(latestSnapshot).toMatchObject({ remainingSeconds: 172, running: true });
  });

  it("calls completion once even when zero is reconciled repeatedly", async () => {
    const onComplete = vi.fn();
    await renderTimer({ initialMinutes: 1, onComplete });

    act(() => {
      latestSnapshot?.start();
      vi.advanceTimersByTime(60_000);
      document.dispatchEvent(new dom.window.Event("visibilitychange"));
      vi.advanceTimersByTime(3_000);
      document.dispatchEvent(new dom.window.Event("visibilitychange"));
    });

    expect(latestSnapshot).toMatchObject({ remainingSeconds: 0, running: false, done: true });
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it("calls completion once for each completed countdown after reset and restart", async () => {
    const onComplete = vi.fn();
    await renderTimer({ initialMinutes: 1, onComplete });

    act(() => {
      latestSnapshot?.start();
    });
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    act(() => {
      latestSnapshot?.reset();
      latestSnapshot?.start();
    });
    act(() => {
      vi.advanceTimersByTime(60_000);
      document.dispatchEvent(new dom.window.Event("visibilitychange"));
    });

    expect(onComplete).toHaveBeenCalledTimes(2);
  });

  it("reconciles the remaining time immediately when the document becomes visible", async () => {
    await renderTimer({ initialMinutes: 5 });

    act(() => {
      latestSnapshot?.start();
      vi.setSystemTime(new Date("2026-07-11T12:00:45Z"));
      document.dispatchEvent(new dom.window.Event("visibilitychange"));
    });

    expect(latestSnapshot?.remainingSeconds).toBe(255);
  });

  it("starts a completed timer from its configured duration", async () => {
    await renderTimer({ initialMinutes: 1 });

    act(() => {
      latestSnapshot?.start();
      vi.advanceTimersByTime(60_000);
      latestSnapshot?.start();
    });

    expect(latestSnapshot).toMatchObject({
      remainingSeconds: 60,
      running: true,
      done: false,
    });
  });

  it("clamps and persists minute changes, resetting a running countdown", async () => {
    const onMinutesChange = vi.fn();
    await renderTimer({ initialMinutes: 5, onMinutesChange });

    act(() => {
      latestSnapshot?.start();
      vi.advanceTimersByTime(1_000);
      latestSnapshot?.setMinutes(3);
    });

    expect(latestSnapshot).toMatchObject({
      minutes: 3,
      remainingSeconds: 180,
      running: false,
      done: false,
    });
    expect(onMinutesChange).toHaveBeenLastCalledWith(3);

    act(() => {
      latestSnapshot?.setMinutes(0);
    });
    expect(latestSnapshot).toMatchObject({ minutes: 1, remainingSeconds: 60 });
    expect(onMinutesChange).toHaveBeenLastCalledWith(1);

    act(() => {
      latestSnapshot?.setMinutes(100);
    });
    expect(latestSnapshot).toMatchObject({ minutes: 99, remainingSeconds: 5940 });
    expect(onMinutesChange).toHaveBeenLastCalledWith(99);

    act(() => {
      latestSnapshot?.setMinutes(1.5);
    });
    expect(latestSnapshot).toMatchObject({ minutes: 2, remainingSeconds: 120 });
    expect(onMinutesChange).toHaveBeenLastCalledWith(2);
  });

  it("uses rerendered callbacks without restarting the active countdown", async () => {
    const initialOnComplete = vi.fn();
    const latestOnComplete = vi.fn();
    const initialOnMinutesChange = vi.fn();
    const latestOnMinutesChange = vi.fn();
    let options = {
      initialMinutes: 1,
      onComplete: initialOnComplete,
      onMinutesChange: initialOnMinutesChange,
    };

    function Harness() {
      latestSnapshot = useClassroomTimer(options);
      return null;
    }

    await act(async () => {
      root?.render(createElement(Harness));
    });
    act(() => {
      latestSnapshot?.start();
    });
    act(() => {
      vi.advanceTimersByTime(10_000);
    });

    options = {
      initialMinutes: 1,
      onComplete: latestOnComplete,
      onMinutesChange: latestOnMinutesChange,
    };
    await act(async () => {
      root?.render(createElement(Harness));
    });
    expect(latestSnapshot).toMatchObject({ remainingSeconds: 50, running: true });

    act(() => {
      latestSnapshot?.setMinutes(1);
    });
    expect(initialOnMinutesChange).not.toHaveBeenCalled();
    expect(latestOnMinutesChange).toHaveBeenCalledWith(1);

    act(() => {
      latestSnapshot?.start();
    });
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(initialOnComplete).not.toHaveBeenCalled();
    expect(latestOnComplete).toHaveBeenCalledTimes(1);
  });

  it("preserves a local duration when persistence echoes it, then applies a different external preference", async () => {
    let options = { initialMinutes: 5 };

    function Harness() {
      latestSnapshot = useClassroomTimer(options);
      return null;
    }

    await act(async () => {
      root?.render(createElement(Harness));
    });
    act(() => {
      latestSnapshot?.setMinutes(3);
      latestSnapshot?.start();
    });
    act(() => {
      vi.advanceTimersByTime(1_000);
    });

    options = { initialMinutes: 3 };
    await act(async () => {
      root?.render(createElement(Harness));
    });
    expect(latestSnapshot).toMatchObject({ minutes: 3, remainingSeconds: 179, running: true });

    options = { initialMinutes: 10 };
    await act(async () => {
      root?.render(createElement(Harness));
    });
    expect(latestSnapshot).toMatchObject({ minutes: 10, remainingSeconds: 600, running: false });
  });

  it("cleans up timers and document listeners without updates after unmount", async () => {
    const onComplete = vi.fn();
    await renderTimer({ initialMinutes: 1, onComplete });

    act(() => {
      latestSnapshot?.start();
      root?.unmount();
      root = null;
      vi.advanceTimersByTime(61_000);
      document.dispatchEvent(new dom.window.Event("visibilitychange"));
    });

    expect(onComplete).not.toHaveBeenCalled();
  });
});
