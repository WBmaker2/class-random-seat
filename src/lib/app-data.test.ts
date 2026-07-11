import { afterEach, describe, expect, it, vi } from "vitest";

const firebaseTestState = vi.hoisted(() => ({
  getDoc: vi.fn(),
  setDoc: vi.fn(),
}));

vi.mock("firebase/firestore", () => ({
  doc: vi.fn(() => ({})),
  getDoc: firebaseTestState.getDoc,
  setDoc: firebaseTestState.setDoc,
}));

vi.mock("./firebase/client", () => ({
  getFirebaseDb: vi.fn(() => ({})),
}));

import { createEmptyAppData, deriveInitialSelection, normalizeAppData } from "./app-data";
import {
  MAX_CLOUD_BACKUP_BYTES,
  assertCloudBackupPayloadSize,
  downloadCloudBackup,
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

function createStrictAppData() {
  const layoutTemplate = { rows: 2, pairsPerRow: 1 };
  const students = [
    createStudent({ id: "student-one", name: "One", gender: "female" }),
    createStudent({ id: "student-two", name: "Two", gender: "male" }),
    createStudent({ id: "student-three", name: "Three", gender: "female" }),
  ];
  const seats = [
    { seatId: "r1-p1-left", row: 1, pair: 1, side: "left" as const, studentId: "student-one", studentName: "One", gender: "female" as const },
    { seatId: "r1-p1-right", row: 1, pair: 1, side: "right" as const, studentId: "student-two", studentName: "Two", gender: "male" as const },
    { seatId: "r2-p1-left", row: 2, pair: 1, side: "left" as const, studentId: "student-three", studentName: "Three", gender: "female" as const },
    { seatId: "r2-p1-right", row: 2, pair: 1, side: "right" as const, studentId: null, studentName: null, gender: null },
  ];
  const plans = ["one", "two", "three"].map((id) =>
    createSeatPlan({ id: `plan-${id}`, layoutTemplate, seats }),
  );

  return {
    version: 2,
    classes: [
      createClassroom({ id: "class-alpha", layoutTemplate, lastViewedSeatPlanId: "plan-one" }),
      createClassroom({ id: "class-beta", name: "Beta" }),
      createClassroom({ id: "class-gamma", name: "Gamma" }),
    ],
    studentsByClass: { "class-alpha": students, "class-beta": [], "class-gamma": [] },
    seatPlansByClass: { "class-alpha": plans, "class-beta": [], "class-gamma": [] },
    preferences: { language: "ko" as const, recentClassId: "class-alpha", timerMinutes: 5 },
  };
}

function cloneStrictAppData() {
  return JSON.parse(JSON.stringify(createStrictAppData())) as {
    classes: Array<Record<string, unknown>>;
    studentsByClass: Record<string, Array<Record<string, unknown>>>;
    seatPlansByClass: Record<string, Array<Record<string, unknown> & { seats: Array<Record<string, unknown>> }>>;
    preferences: Record<string, unknown>;
    version: number;
  };
}

afterEach(() => {
  firebaseTestState.getDoc.mockReset();
  firebaseTestState.setDoc.mockReset();
});

describe("cloud backup data boundary", () => {
  it.each([
    ["class", (data: ReturnType<typeof cloneStrictAppData>) => { data.classes[1].unexpected = true; }],
    ["student", (data: ReturnType<typeof cloneStrictAppData>) => { data.studentsByClass["class-alpha"][1].gender = "unknown"; }],
    ["seat plan", (data: ReturnType<typeof cloneStrictAppData>) => { data.seatPlansByClass["class-alpha"][1].title = ""; }],
    ["seat", (data: ReturnType<typeof cloneStrictAppData>) => { data.seatPlansByClass["class-alpha"][0].seats[1].side = "middle"; }],
    ["orphan map key", (data: ReturnType<typeof cloneStrictAppData>) => { data.studentsByClass.orphan = []; }],
  ])("rejects a malformed middle %s before setDoc", async (_label, mutate) => {
    const malformed = cloneStrictAppData();
    mutate(malformed);

    await expect(uploadCloudBackup("owner", malformed as never)).rejects.toMatchObject({
      name: "CloudBackupValidationError",
    });
    expect(firebaseTestState.setDoc).not.toHaveBeenCalled();
  });

  it("writes only a serialized schema v2 backup document", async () => {
    firebaseTestState.setDoc.mockResolvedValue(undefined);

    await uploadCloudBackup("owner", createStrictAppData());

    expect(firebaseTestState.setDoc).toHaveBeenCalledWith(
      {},
      expect.objectContaining({
        schemaVersion: 2,
        appDataVersion: 2,
        timerMinutes: 5,
        payload: expect.any(String),
      }),
    );
  });

  it("rejects corrupt serialized payloads and metadata mismatches on download", async () => {
    firebaseTestState.getDoc.mockResolvedValue({
      exists: () => true,
      data: () => ({ schemaVersion: 2, savedAt: "2026-04-15T12:00:00.000Z", appDataVersion: 2, payload: "{broken" }),
    });
    await expect(downloadCloudBackup("owner", "ko")).rejects.toMatchObject({
      name: "CloudBackupValidationError",
    });

    const payload = JSON.stringify(createStrictAppData());
    firebaseTestState.getDoc.mockResolvedValue({
      exists: () => true,
      data: () => ({ schemaVersion: 2, savedAt: "2026-04-15T12:00:00.000Z", appDataVersion: 2, timerMinutes: 6, payload }),
    });
    await expect(downloadCloudBackup("owner", "ko")).rejects.toMatchObject({
      name: "CloudBackupValidationError",
    });
  });

  it("reads a strict legacy object schema v1 backup", async () => {
    const legacy = cloneStrictAppData();
    legacy.version = 1;
    delete legacy.preferences.timerMinutes;
    firebaseTestState.getDoc.mockResolvedValue({
      exists: () => true,
      data: () => ({ schemaVersion: 1, savedAt: "2026-04-15T12:00:00.000Z", appData: legacy }),
    });

    await expect(downloadCloudBackup("owner", "en")).resolves.toMatchObject({
      schemaVersion: 1,
      savedAt: "2026-04-15T12:00:00.000Z",
      appData: { version: 2, preferences: { timerMinutes: 5 } },
    });
  });

  it("allows the exact payload byte limit and rejects limit plus one with bytes and limit", () => {
    expect(() => assertCloudBackupPayloadSize("a".repeat(MAX_CLOUD_BACKUP_BYTES))).not.toThrow();
    expect(() => assertCloudBackupPayloadSize("a".repeat(MAX_CLOUD_BACKUP_BYTES + 1))).toThrow(
      expect.objectContaining({
        name: "CloudBackupTooLargeError",
        bytes: MAX_CLOUD_BACKUP_BYTES + 1,
        limit: MAX_CLOUD_BACKUP_BYTES,
      }),
    );
  });
});
