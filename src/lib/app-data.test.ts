import { describe, expect, it, vi } from "vitest";

const firebaseTestState = vi.hoisted(() => ({
  setDoc: vi.fn(),
}));

vi.mock("firebase/firestore", () => ({
  doc: vi.fn(() => ({})),
  getDoc: vi.fn(),
  setDoc: firebaseTestState.setDoc,
}));

vi.mock("./firebase/client", () => ({
  getFirebaseDb: vi.fn(() => ({})),
}));

import { createEmptyAppData, deriveInitialSelection, normalizeAppData } from "./app-data";
import {
  CLOUD_BACKUP_SCHEMA_VERSION,
  normalizeCloudBackup,
  uploadCloudBackup,
} from "./firebase/data";
import { ClassroomRecord, SeatPlanRecord, StudentRecord } from "./types";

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

function createStudent(overrides: Partial<StudentRecord> = {}): StudentRecord {
  return {
    id: "student-alpha",
    name: "Alice",
    gender: "female",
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

describe("normalizeAppData", () => {
  it("falls back safely when local data is corrupted or partial", () => {
    expect(normalizeAppData(null, "en")).toEqual(createEmptyAppData("en"));

    expect(
      normalizeAppData(
        {
          version: 1,
          classes: [createClassroom()],
          studentsByClass: "broken",
          seatPlansByClass: undefined,
          preferences: {
            language: "jp",
          },
        },
        "ko",
      ),
    ).toEqual({
      version: 2,
      classes: [createClassroom()],
      studentsByClass: {
        "class-alpha": [],
      },
      seatPlansByClass: {
        "class-alpha": [],
      },
      preferences: {
        language: "ko",
        recentClassId: "class-alpha",
        timerMinutes: 5,
      },
    });
  });

  it("migrates unknown versions into the current data shape", () => {
    const normalized = normalizeAppData(
      {
        version: 999,
        classes: [createClassroom()],
        studentsByClass: {
          "class-alpha": [createStudent()],
        },
        seatPlansByClass: {
          "class-alpha": [createSeatPlan()],
        },
        preferences: {
          language: "en",
          recentClassId: "class-alpha",
          lastBackupAt: "2026-01-02T00:00:00.000Z",
        },
      },
      "ko",
    );

    expect(normalized.version).toBe(2);
    expect(normalized.classes).toEqual([createClassroom({ lastViewedSeatPlanId: "seatplan-alpha" })]);
    expect(normalized.studentsByClass["class-alpha"]).toEqual([createStudent()]);
    expect(normalized.seatPlansByClass["class-alpha"]).toEqual([createSeatPlan()]);
    expect(normalized.preferences).toEqual({
      language: "en",
      recentClassId: "class-alpha",
      lastBackupAt: "2026-01-02T00:00:00.000Z",
      timerMinutes: 5,
    });
  });

  it("normalizes stale recent and last-viewed selections to valid ids", () => {
    const normalized = normalizeAppData(
      {
        version: 2,
        classes: [
          createClassroom({
            id: "class-alpha",
            name: "Alpha",
            lastViewedSeatPlanId: "missing-seatplan",
          }),
          createClassroom({
            id: "class-beta",
            name: "Beta",
            lastViewedSeatPlanId: "missing-seatplan",
          }),
        ],
        studentsByClass: {},
        seatPlansByClass: {
          "class-alpha": [createSeatPlan({ id: "seatplan-alpha" })],
          "class-beta": [createSeatPlan({ id: "seatplan-beta" })],
        },
        preferences: {
          language: "ko",
          recentClassId: "missing-class",
        },
      },
      "en",
    );

    expect(normalized.preferences.recentClassId).toBe("class-alpha");
    expect(normalized.classes).toEqual([
      createClassroom({
        id: "class-alpha",
        name: "Alpha",
        lastViewedSeatPlanId: "seatplan-alpha",
      }),
      createClassroom({
        id: "class-beta",
        name: "Beta",
        lastViewedSeatPlanId: "seatplan-beta",
      }),
    ]);
    expect(deriveInitialSelection(normalized)).toEqual({
      selectedClassId: "class-alpha",
      selectedSeatPlanId: "seatplan-alpha",
    });
  });

  it("removes a stale last-viewed seat-plan reference when a class has no plans", () => {
    const normalized = normalizeAppData(
      {
        version: 2,
        classes: [createClassroom({ lastViewedSeatPlanId: "deleted-seatplan" })],
        studentsByClass: { "class-alpha": [] },
        seatPlansByClass: { "class-alpha": [] },
        preferences: { language: "ko", recentClassId: "class-alpha" },
      },
      "en",
    );

    expect(normalized.classes[0]).not.toHaveProperty("lastViewedSeatPlanId");
    expect(deriveInitialSelection(normalized).selectedSeatPlanId).toBe("");
  });

  it("migrates version 1 data with the default timer duration", () => {
    const normalized = normalizeAppData(
      {
        version: 1,
        classes: [],
        studentsByClass: {},
        seatPlansByClass: {},
        preferences: {
          language: "ko",
        },
      },
      "en",
    );

    expect(normalized.version).toBe(2);
    expect(normalized.preferences.timerMinutes).toBe(5);
  });

  it("clamps timer minutes to a whole minute in the supported range", () => {
    expect(
      normalizeAppData(
        {
          version: 2,
          classes: [],
          studentsByClass: {},
          seatPlansByClass: {},
          preferences: { language: "en", timerMinutes: 0 },
        },
        "ko",
      ).preferences.timerMinutes,
    ).toBe(1);

    expect(
      normalizeAppData(
        {
          version: 2,
          classes: [],
          studentsByClass: {},
          seatPlansByClass: {},
          preferences: { language: "en", timerMinutes: 120.8 },
        },
        "ko",
      ).preferences.timerMinutes,
    ).toBe(99);
  });
});

describe("normalizeCloudBackup", () => {
  it("fills missing class maps when a backup payload is partial", () => {
    const backup = normalizeCloudBackup(
      {
        appData: {
          version: 1,
          classes: [createClassroom()],
          preferences: {
            language: "en",
          },
        },
        updatedAt: "2026-01-02T00:00:00.000Z",
      },
      "ko",
    );

    expect(backup).toEqual({
      schemaVersion: CLOUD_BACKUP_SCHEMA_VERSION,
      savedAt: "2026-01-02T00:00:00.000Z",
      appData: {
        version: 2,
        classes: [createClassroom()],
        studentsByClass: {
          "class-alpha": [],
        },
        seatPlansByClass: {
          "class-alpha": [],
        },
        preferences: {
          language: "en",
          lastBackupAt: "2026-01-02T00:00:00.000Z",
          recentClassId: "class-alpha",
          timerMinutes: 5,
        },
      },
    });
  });

  it("drops stale restore references before the cloud backup is accepted", () => {
    const backup = normalizeCloudBackup(
      {
        schemaVersion: CLOUD_BACKUP_SCHEMA_VERSION,
        savedAt: "2026-01-03T00:00:00.000Z",
        appData: {
          version: 2,
          classes: [
            createClassroom({
              id: "class-alpha",
              lastViewedSeatPlanId: "missing-seatplan",
            }),
          ],
          studentsByClass: {},
          seatPlansByClass: {
            "class-alpha": [createSeatPlan({ id: "seatplan-alpha" })],
          },
          preferences: {
            language: "ko",
            recentClassId: "missing-class",
          },
        },
      },
      "en",
    );

    expect(backup).toEqual({
      schemaVersion: CLOUD_BACKUP_SCHEMA_VERSION,
      savedAt: "2026-01-03T00:00:00.000Z",
      appData: {
        version: 2,
        classes: [
          createClassroom({
            id: "class-alpha",
            lastViewedSeatPlanId: "seatplan-alpha",
          }),
        ],
        studentsByClass: {
          "class-alpha": [],
        },
        seatPlansByClass: {
          "class-alpha": [createSeatPlan({ id: "seatplan-alpha" })],
        },
        preferences: {
          language: "ko",
          lastBackupAt: "2026-01-03T00:00:00.000Z",
          recentClassId: "class-alpha",
          timerMinutes: 5,
        },
      },
    });
  });

  it("rejects backups with an unsupported explicit schema version", () => {
    expect(
      normalizeCloudBackup(
        {
          schemaVersion: 999,
          savedAt: "2026-01-03T00:00:00.000Z",
          appData: {
            version: 1,
            classes: [createClassroom()],
            studentsByClass: {
              "class-alpha": [createStudent()],
            },
            seatPlansByClass: {
              "class-alpha": [createSeatPlan()],
            },
            preferences: {
              language: "en",
            },
          },
        },
        "ko",
      ),
    ).toBeNull();
  });

  it("hydrates lastBackupAt from legacy envelope metadata when preferences are missing it", () => {
    const backup = normalizeCloudBackup(
      {
        savedAt: "2026-01-04T00:00:00.000Z",
        appData: {
          version: 1,
          classes: [createClassroom()],
          studentsByClass: {
            "class-alpha": [],
          },
          seatPlansByClass: {
            "class-alpha": [],
          },
          preferences: {
            language: "en",
          },
        },
      },
      "ko",
    );

    expect(backup?.appData.preferences.lastBackupAt).toBe("2026-01-04T00:00:00.000Z");
  });

  it("generates a non-empty savedAt timestamp for legacy backups without metadata", () => {
    const backup = normalizeCloudBackup(
      {
        version: 1,
        classes: [],
        studentsByClass: {},
        seatPlansByClass: {},
        preferences: {
          language: "en",
        },
      },
      "ko",
    );

    expect(backup).not.toBeNull();
    expect(backup?.savedAt).toMatch(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/,
    );
  });
});

describe("uploadCloudBackup", () => {
  it("rejects oversized serialized UTF-8 backups before Firestore is written", async () => {
    firebaseTestState.setDoc.mockResolvedValue(undefined);
    const appData = {
      ...createEmptyAppData("ko"),
      classes: [createClassroom({ memo: "가".repeat(900 * 1024) })],
      studentsByClass: { "class-alpha": [] },
      seatPlansByClass: { "class-alpha": [] },
      preferences: { language: "ko" as const, recentClassId: "class-alpha", timerMinutes: 5 },
    };

    await expect(uploadCloudBackup("owner", appData)).rejects.toMatchObject({
      name: "CloudBackupTooLargeError",
    });
    expect(firebaseTestState.setDoc).not.toHaveBeenCalled();
  });
});
