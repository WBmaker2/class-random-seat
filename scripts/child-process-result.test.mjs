import { describe, expect, it, vi } from "vitest";

import {
  WINDOWS_SIGNAL_EXIT_CODE,
  relayChildProcessResult,
} from "./child-process-result.mjs";

function createOptions(overrides = {}) {
  return {
    commandName: "test runner",
    kill: vi.fn(),
    platform: "linux",
    report: vi.fn(),
    ...overrides,
  };
}

describe("relayChildProcessResult", () => {
  it.each([0, 7])("returns numeric child status %i unchanged", (status) => {
    expect(relayChildProcessResult({ status }, createOptions())).toBe(status);
  });

  it("reports a spawn error and returns a nonzero status", () => {
    const report = vi.fn();

    expect(
      relayChildProcessResult({ error: new Error("binary was not found") }, createOptions({ report })),
    ).toBe(1);
    expect(report).toHaveBeenCalledWith("test runner failed to start: binary was not found");
  });

  it("relays a POSIX signal through an injected kill function without killing the test process", () => {
    const kill = vi.fn();

    expect(
      relayChildProcessResult({ signal: "SIGTERM", status: null }, createOptions({ kill })),
    ).toBe(1);
    expect(kill).toHaveBeenCalledWith(process.pid, "SIGTERM");
  });

  it("reports Windows signal fallback and returns its documented nonzero code", () => {
    const kill = vi.fn();
    const report = vi.fn();

    expect(
      relayChildProcessResult(
        { signal: "SIGTERM", status: null },
        createOptions({ kill, platform: "win32", report }),
      ),
    ).toBe(WINDOWS_SIGNAL_EXIT_CODE);
    expect(kill).not.toHaveBeenCalled();
    expect(report).toHaveBeenCalledWith(
      `test runner ended from SIGTERM; Windows cannot relay that signal, exiting ${WINDOWS_SIGNAL_EXIT_CODE}.`,
    );
  });

  it("reports an unexpected result without status, signal, or error", () => {
    const report = vi.fn();

    expect(relayChildProcessResult(null, createOptions({ report }))).toBe(1);
    expect(report).toHaveBeenCalledWith("test runner ended without a status, signal, or error.");
  });
});
