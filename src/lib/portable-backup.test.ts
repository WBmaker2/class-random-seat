import { describe, expect, it } from "vitest";

import { createEmptyAppData } from "./app-data";
import {
  PortableBackupParseError,
  createPortableBackup,
  parsePortableBackup,
} from "./portable-backup";

describe("portable backups", () => {
  it("creates a schema-versioned backup with the provided timestamp", () => {
    expect(createPortableBackup(createEmptyAppData("ko"), "2026-04-14T12:00:00.000Z")).toEqual({
      schemaVersion: 1,
      savedAt: "2026-04-14T12:00:00.000Z",
      appData: createEmptyAppData("ko"),
    });
  });

  it("rejects malformed JSON with a typed error", () => {
    expect(() => parsePortableBackup("{", "ko")).toThrow(PortableBackupParseError);
    try {
      parsePortableBackup("{", "ko");
    } catch (error) {
      expect(error).toMatchObject({ code: "invalid-json" });
    }
  });

  it("rejects unsupported envelopes with a typed error", () => {
    try {
      parsePortableBackup(
        JSON.stringify({ schemaVersion: 2, savedAt: "2026-04-14T12:00:00.000Z", appData: {} }),
        "ko",
      );
    } catch (error) {
      expect(error).toMatchObject({ code: "unsupported-schema" });
    }
  });

  it("accepts legacy raw app data and migrates it to version 2", () => {
    const backup = parsePortableBackup(
      JSON.stringify({
        version: 1,
        classes: [],
        studentsByClass: {},
        seatPlansByClass: {},
        preferences: { language: "en" },
      }),
      "ko",
    );

    expect(backup.schemaVersion).toBe(1);
    expect(backup.appData.version).toBe(2);
    expect(backup.appData.preferences.timerMinutes).toBe(5);
  });
});
