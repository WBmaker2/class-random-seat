import { act, createElement } from "react";
import { createRoot, Root } from "react-dom/client";
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const authState = vi.hoisted(() => ({
  auth: { name: "auth-instance" },
  getFirebaseAuth: vi.fn(),
  getRedirectResult: vi.fn(),
  onAuthStateChanged: vi.fn(),
  unsubscribe: vi.fn(),
}));

vi.mock("firebase/auth", () => ({
  getRedirectResult: authState.getRedirectResult,
  onAuthStateChanged: authState.onAuthStateChanged,
}));

vi.mock("@/lib/firebase/client", () => ({
  getFirebaseAuth: authState.getFirebaseAuth,
  hasFirebaseConfig: true,
}));

import { useCloudAuth } from "./use-cloud-auth";

describe("useCloudAuth", () => {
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
    authState.getFirebaseAuth.mockReset().mockReturnValue(authState.auth);
    authState.getRedirectResult.mockReset();
    authState.onAuthStateChanged.mockReset().mockImplementation(() => authState.unsubscribe);
    authState.unsubscribe.mockReset();
  });

  afterEach(() => {
    if (root) {
      act(() => root?.unmount());
    }
    root = null;
    vi.unstubAllGlobals();
  });

  it("subscribes once across rerenders and ignores redirect completion after unmount", async () => {
    let resolveRedirect: (value: { user: unknown } | null) => void = () => undefined;
    authState.getRedirectResult.mockReturnValue(
      new Promise((resolve) => {
        resolveRedirect = resolve;
      }),
    );
    const connected = vi.fn();

    function Harness({ label }: { label: string }) {
      useCloudAuth({ onConnected: () => connected(label) });
      return createElement("span", null, label);
    }

    await act(async () => {
      root?.render(createElement(Harness, { label: "first" }));
    });
    await act(async () => {
      root?.render(createElement(Harness, { label: "second" }));
    });

    expect(authState.getFirebaseAuth).toHaveBeenCalledTimes(1);
    expect(authState.getRedirectResult).toHaveBeenCalledTimes(1);
    expect(authState.onAuthStateChanged).toHaveBeenCalledTimes(1);

    await act(async () => {
      root?.unmount();
    });
    root = null;
    resolveRedirect({ user: { uid: "teacher-one" } });
    await Promise.resolve();

    expect(authState.unsubscribe).toHaveBeenCalledTimes(1);
    expect(connected).not.toHaveBeenCalled();
  });
});
