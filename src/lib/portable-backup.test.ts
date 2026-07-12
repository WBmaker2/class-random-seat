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
    const parseUnsupportedBackup = () =>
      parsePortableBackup(
        JSON.stringify({ schemaVersion: 2, savedAt: "2026-04-14T12:00:00.000Z", appData: {} }),
        "ko",
      );

    expect(parseUnsupportedBackup).toThrowError(PortableBackupParseError);
    try {
      parseUnsupportedBackup();
    } catch (error) {
      expect(error).toMatchObject({ code: "unsupported-schema" });
    }
  });

  it("rejects envelopes whose app data is structurally incomplete", () => {
    const parseMalformedBackup = () =>
      parsePortableBackup(
        JSON.stringify({ schemaVersion: 1, savedAt: "2026-04-14T12:00:00.000Z", appData: {} }),
        "ko",
      );

    expect(parseMalformedBackup).toThrowError(PortableBackupParseError);
    try {
      parseMalformedBackup();
    } catch (error) {
      expect(error).toMatchObject({ code: "malformed-backup" });
    }
  });

  it("rejects an envelope with unexpected top-level data", () => {
    expect(() =>
      parsePortableBackup(
        JSON.stringify({
          schemaVersion: 1,
          savedAt: "2026-07-12T12:00:00.000Z",
          appData: createEmptyAppData("ko"),
          untrustedExtra: true,
        }),
        "ko",
      ),
    ).toThrow(PortableBackupParseError);
  });

  it.each(["not-a-date", "0", "2026-04-14", "2026-04-14T12:00:00Z", "2026-02-30T12:00:00.000Z"]) (
    "rejects a portable backup with invalid savedAt %s",
    (savedAt) => {
      expect(() =>
        parsePortableBackup(
          JSON.stringify({ schemaVersion: 1, savedAt, appData: createEmptyAppData("ko") }),
          "ko",
        ),
      ).toThrow(PortableBackupParseError);
    },
  );

  it.each(["version", "classes", "studentsByClass", "seatPlansByClass", "preferences"])(
    "requires envelope app data to include %s",
    (missingField) => {
      const appData: Record<string, unknown> = { ...createEmptyAppData("ko") };
      delete appData[missingField];

      expect(() =>
        parsePortableBackup(
          JSON.stringify({
            schemaVersion: 1,
            savedAt: "2026-04-14T12:00:00.000Z",
            appData,
          }),
          "ko",
        ),
      ).toThrowError(PortableBackupParseError);
    },
  );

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

  it("rejects partial legacy raw data instead of treating corruption as empty records", () => {
    expect(() =>
      parsePortableBackup(
        JSON.stringify({
          version: 1,
          classes: [],
          preferences: { language: "en" },
        }),
        "ko",
      ),
    ).toThrow(PortableBackupParseError);
  });

  it("accepts a structurally valid version 1 envelope", () => {
    const backup = parsePortableBackup(
      JSON.stringify({
        schemaVersion: 1,
        savedAt: "2026-04-14T12:00:00.000Z",
        appData: {
          version: 1,
          classes: [],
          studentsByClass: {},
          seatPlansByClass: {},
          preferences: { language: "en" },
        },
      }),
      "ko",
    );

    expect(backup.appData).toMatchObject({
      version: 2,
      preferences: { language: "en", timerMinutes: 5 },
    });
  });

  it("rejects nested corruption instead of silently dropping records during normalization", () => {
    const malformed = {
      version: 2,
      classes: [
        {
          id: "class-alpha",
          name: "Alpha",
          memo: "",
          layoutTemplate: { rows: 1, pairsPerRow: 1 },
          createdAt: "2026-07-12T00:00:00.000Z",
          updatedAt: "2026-07-12T00:00:00.000Z",
        },
      ],
      studentsByClass: { "class-alpha": [{ id: "student-alpha", name: "Kim", gender: "unknown" }] },
      seatPlansByClass: { "class-alpha": [] },
      preferences: { language: "ko", timerMinutes: 5 },
    };

    expect(() => parsePortableBackup(JSON.stringify(malformed), "ko")).toThrow(PortableBackupParseError);
  });
});
