import { act, createElement } from "react";
import { createRoot, Root } from "react-dom/client";
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ClassroomTimer } from "@/hooks/use-classroom-timer";

import { TimerSection } from "./timer-section";

const t = (key: string) => key;

const durationCases = [
  ["", 1],
  ["0", 1],
  ["100", 99],
  ["1.5", 2],
] as const;

describe("TimerSection", () => {
  let dom: JSDOM;
  let container: HTMLDivElement;
  let root: Root | null = null;
  let timer: ClassroomTimer;

  beforeEach(() => {
    dom = new JSDOM("<!doctype html><html><body></body></html>", {
      url: "http://localhost",
    });
    container = dom.window.document.createElement("div");
    dom.window.document.body.appendChild(container);
    vi.stubGlobal("window", dom.window);
    vi.stubGlobal("document", dom.window.document);
    vi.stubGlobal("navigator", dom.window.navigator);
    vi.stubGlobal("HTMLElement", dom.window.HTMLElement);
    vi.stubGlobal("HTMLInputElement", dom.window.HTMLInputElement);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    timer = {
      minutes: 5,
      remainingSeconds: 300,
      running: false,
      done: false,
      setMinutes: vi.fn(),
      start: vi.fn(),
      pause: vi.fn(),
      reset: vi.fn(),
    };
    root = createRoot(container);
  });

  afterEach(() => {
    if (root) {
      act(() => {
        root?.unmount();
      });
      root = null;
    }
    vi.unstubAllGlobals();
  });

  async function renderTimerSection() {
    await act(async () => {
      root?.render(
        createElement(TimerSection, {
          onStart: () => Promise.resolve(),
          t,
          timer,
        }),
      );
    });
  }

  function setDuration(value: string) {
    const input = container.querySelector<HTMLInputElement>("#custom-minutes-home");
    expect(input).not.toBeNull();

    act(() => {
      const valueSetter = Object.getOwnPropertyDescriptor(
        dom.window.HTMLInputElement.prototype,
        "value",
      )?.set;
      valueSetter?.call(input, value);
      input?.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
    });
  }

  it.each(durationCases)("normalizes %j on Enter submission", async (value, expectedMinutes) => {
    await renderTimerSection();
    const form = container.querySelector("form");
    expect(form).not.toBeNull();
    expect(form?.noValidate).toBe(true);

    setDuration(value);
    act(() => {
      form?.dispatchEvent(new dom.window.Event("submit", { bubbles: true, cancelable: true }));
    });

    expect(timer.setMinutes).toHaveBeenLastCalledWith(expectedMinutes);
  });

  it.each(durationCases)("normalizes %j on blur", async (value, expectedMinutes) => {
    await renderTimerSection();
    setDuration(value);

    act(() => {
      container
        .querySelector<HTMLInputElement>("#custom-minutes-home")
        ?.dispatchEvent(new dom.window.Event("focusout", { bubbles: true }));
    });

    expect(timer.setMinutes).toHaveBeenLastCalledWith(expectedMinutes);
  });

  it("keeps the native range metadata while application validation owns submission", async () => {
    await renderTimerSection();
    const input = container.querySelector<HTMLInputElement>("#custom-minutes-home");
    const pauseButton = Array.from(container.querySelectorAll("button")).find(
      (button) => button.textContent === "pause",
    );

    expect(input).toMatchObject({ min: "1", max: "99", step: "1" });
    expect(pauseButton?.disabled).toBe(true);
  });
});
