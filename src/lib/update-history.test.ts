import { describe, expect, it } from "vitest";

import { UPDATE_HISTORY } from "./update-history";

describe("UPDATE_HISTORY", () => {
  it("records the verified task delivery dates and the 1.1.0 release", () => {
    expect(UPDATE_HISTORY.developedAt).toBe("2026-03-17");
    expect(UPDATE_HISTORY.latestImprovedAt).toBe("2026-07-12");
    expect(UPDATE_HISTORY.entries.map((entry) => [entry.date, entry.version])).toEqual([
      ["2026-03-17", "v1.0.0"],
      ["2026-07-11", "v1.0.8"],
      ["2026-07-11", "v1.0.8"],
      ["2026-07-11", "v1.0.8"],
      ["2026-07-12", "v1.0.8"],
      ["2026-07-12", "v1.0.8"],
      ["2026-07-12", "v1.0.8"],
      ["2026-07-12", "v1.1.0"],
      ["2026-07-12", "v1.1.0"],
    ]);
  });

  it("records the 1.1.0 integration hardening details in both languages", () => {
    const entry = UPDATE_HISTORY.entries.at(-1);

    expect(entry).toMatchObject({
      date: "2026-07-12",
      version: "v1.1.0",
      ko: expect.stringContaining("레거시 백업"),
      en: expect.stringContaining("strict ISO"),
    });
    expect(entry?.en).toContain("legacy backup");
    expect(entry?.en).toContain("worktree-safe verification");
  });

  it("keeps entries in chronological order with the latest entry matching latestImprovedAt", () => {
    const dates = UPDATE_HISTORY.entries.map((entry) => entry.date);

    expect([...dates].sort()).toEqual(dates);
    expect(dates.at(-1)).toBe(UPDATE_HISTORY.latestImprovedAt);
  });
});
