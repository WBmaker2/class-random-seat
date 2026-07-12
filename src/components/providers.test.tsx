import { act, createElement } from "react";
import { createRoot, Root } from "react-dom/client";
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AppProviders, useLanguage } from "./providers";

describe("AppProviders", () => {
  let dom: JSDOM;
  let container: HTMLDivElement;
  let root: Root | null = null;

  beforeEach(() => {
    dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost" });
    container = dom.window.document.createElement("div");
    dom.window.document.body.appendChild(container);
    vi.stubGlobal("window", dom.window);
    vi.stubGlobal("document", dom.window.document);
    vi.stubGlobal("navigator", dom.window.navigator);
    vi.stubGlobal("HTMLElement", dom.window.HTMLElement);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    root = createRoot(container);
  });

  afterEach(() => {
    if (root) {
      act(() => root?.unmount());
    }
    root = null;
    vi.unstubAllGlobals();
  });

  it("keeps language selection usable when browser storage reads and writes throw", async () => {
    Object.defineProperty(dom.window, "localStorage", {
      configurable: true,
      value: {
        getItem() {
          throw new Error("Blocked read");
        },
        setItem() {
          throw new Error("Blocked write");
        },
      },
    });

    function Consumer() {
      const { language, setLanguage } = useLanguage();

      return createElement(
        "button",
        { onClick: () => setLanguage("en") },
        language,
      );
    }

    await act(async () => {
      root?.render(createElement(AppProviders, null, createElement(Consumer)));
    });
    expect(container.textContent).toBe("ko");

    await act(async () => {
      container.querySelector("button")?.click();
    });
    expect(container.textContent).toBe("en");
  });
});
