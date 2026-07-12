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

  it("anonymizes orphaned and partially occupied legacy seats while preserving valid historical snapshots", async () => {
    const legacy = {
      version: 1,
      classes: [createClassroom({ layoutTemplate: { rows: 1, pairsPerRow: 2 } })],
      studentsByClass: {
        "class-alpha": [createStudent({ id: "student-current", name: "Current", gender: "female" })],
      },
      seatPlansByClass: {
        "class-alpha": [
          createSeatPlan({
            layoutTemplate: { rows: 1, pairsPerRow: 2 },
            seats: [
              { seatId: "r1-p1-left", row: 1, pair: 1, side: "left", studentId: "student-current", studentName: "Former name", gender: "male" },
              { seatId: "r1-p1-right", row: 1, pair: 1, side: "right", studentId: "student-deleted", studentName: "Deleted student", gender: "female" },
              { seatId: "r1-p2-left", row: 1, pair: 2, side: "left", studentId: null, studentName: "Leaked name", gender: "male" },
              { seatId: "r1-p2-right", row: 1, pair: 2, side: "right", studentId: "student-current", studentName: null, gender: "female" },
            ],
          }),
        ],
      },
      preferences: { language: "ko" },
    };

    const normalized = normalizeAppData(legacy, "en");
    const seats = normalized.seatPlansByClass["class-alpha"][0].seats;

    expect(seats).toEqual([
      expect.objectContaining({ studentId: "student-current", studentName: "Former name", gender: "male" }),
      expect.objectContaining({ studentId: null, studentName: null, gender: null }),
      expect.objectContaining({ studentId: null, studentName: null, gender: null }),
      expect.objectContaining({ studentId: null, studentName: null, gender: null }),
    ]);

    const { validateStrictAppData } = await import("./strict-app-data");
    expect(validateStrictAppData(normalized).appData).toBe(normalized);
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

  it("uploads historical seat snapshots after the current student name and gender change", async () => {
    const appData = cloneStrictAppData();
    appData.studentsByClass["class-alpha"][0].name = "Renamed";
    appData.studentsByClass["class-alpha"][0].gender = "male";
    firebaseTestState.setDoc.mockResolvedValue(undefined);

    await expect(uploadCloudBackup("owner", appData as never)).resolves.toBeUndefined();
    expect(firebaseTestState.setDoc).toHaveBeenCalledOnce();
    expect(
      JSON.parse(firebaseTestState.setDoc.mock.calls[0][1].payload).seatPlansByClass["class-alpha"][0]
        .seats[0],
    ).toMatchObject({
      studentId: "student-one",
      studentName: "One",
      gender: "female",
    });
  });

  it("reads a legacy historical seat snapshot after the current student changes", async () => {
    const legacy = cloneStrictAppData();
    legacy.version = 1;
    delete legacy.preferences.timerMinutes;
    legacy.studentsByClass["class-alpha"][0].name = "Renamed";
    legacy.studentsByClass["class-alpha"][0].gender = "male";
    firebaseTestState.getDoc.mockResolvedValue({
      exists: () => true,
      data: () => ({ schemaVersion: 1, savedAt: "2026-04-15T12:00:00.000Z", appData: legacy }),
    });

    const backup = await downloadCloudBackup("owner", "en");

    expect(backup).toMatchObject({ schemaVersion: 1 });
    expect(backup?.appData.seatPlansByClass["class-alpha"][0].seats[0]).toMatchObject({
      studentId: "student-one",
      studentName: "One",
      gender: "female",
    });
  });

  it("uploads fully anonymized historical seats after permanent student deletion", async () => {
    const appData = cloneStrictAppData();
    appData.studentsByClass["class-alpha"] = appData.studentsByClass["class-alpha"].filter(
      (student) => student.id !== "student-one",
    );
    appData.seatPlansByClass["class-alpha"].forEach((plan) => {
      plan.seats[0].studentId = null;
      plan.seats[0].studentName = null;
      plan.seats[0].gender = null;
    });
    firebaseTestState.setDoc.mockResolvedValue(undefined);

    await expect(uploadCloudBackup("owner", appData as never)).resolves.toBeUndefined();
  });

  it.each([
    ["a name without a student id", (data: ReturnType<typeof cloneStrictAppData>) => { data.seatPlansByClass["class-alpha"][0].seats[0].studentId = null; }],
    ["a missing snapshot name", (data: ReturnType<typeof cloneStrictAppData>) => { data.seatPlansByClass["class-alpha"][0].seats[0].studentName = null; }],
    ["an invalid snapshot gender", (data: ReturnType<typeof cloneStrictAppData>) => { data.seatPlansByClass["class-alpha"][0].seats[0].gender = "unknown"; }],
  ])("rejects malformed occupied seats with %s", async (_label, mutate) => {
    const malformed = cloneStrictAppData();
    mutate(malformed);

    await expect(uploadCloudBackup("owner", malformed as never)).rejects.toMatchObject({
      name: "CloudBackupValidationError",
    });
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

    firebaseTestState.getDoc.mockResolvedValue({
      exists: () => true,
      data: () => ({ schemaVersion: 2, savedAt: "2026-04-15T12:00:00.000Z", appDataVersion: 1, payload }),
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

  it("reads the merge-base cloud document shape and derives savedAt from updatedAt", async () => {
    const legacy = cloneStrictAppData();
    legacy.version = 1;
    delete legacy.preferences.timerMinutes;
    firebaseTestState.getDoc.mockResolvedValue({
      exists: () => true,
      data: () => ({ appData: legacy, updatedAt: "2026-04-15T12:00:00.000Z" }),
    });

    await expect(downloadCloudBackup("owner", "en")).resolves.toMatchObject({
      schemaVersion: 1,
      savedAt: "2026-04-15T12:00:00.000Z",
      appData: { version: 2, preferences: { timerMinutes: 5 } },
    });
  });

  it.each([
    ["invalid legacy updatedAt", { appData: createStrictAppData(), updatedAt: "2026-02-30T12:00:00.000Z" }],
    ["noncanonical legacy updatedAt", { appData: createStrictAppData(), updatedAt: "0" }],
    ["ambiguous legacy metadata", { schemaVersion: 1, appData: createStrictAppData(), updatedAt: "2026-04-15T12:00:00.000Z" }],
  ])("rejects %s with the cloud validation error", async (_label, document) => {
    firebaseTestState.getDoc.mockResolvedValue({
      exists: () => true,
      data: () => document,
    });

    await expect(downloadCloudBackup("owner", "ko")).rejects.toMatchObject({
      name: "CloudBackupValidationError",
    });
  });

  it("rejects a serialized cloud backup with a noncanonical savedAt", async () => {
    firebaseTestState.getDoc.mockResolvedValue({
      exists: () => true,
      data: () => ({
        schemaVersion: 2,
        savedAt: "March 3, 2026",
        appDataVersion: 2,
        payload: JSON.stringify(createStrictAppData()),
      }),
    });

    await expect(downloadCloudBackup("owner", "ko")).rejects.toMatchObject({
      name: "CloudBackupValidationError",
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

  it.each([
    ["a duplicate class id", (data: ReturnType<typeof cloneStrictAppData>) => { data.classes[2].id = "class-beta"; }],
    ["a duplicate student id", (data: ReturnType<typeof cloneStrictAppData>) => { data.studentsByClass["class-alpha"][2].id = "student-two"; }],
    ["a duplicate plan id", (data: ReturnType<typeof cloneStrictAppData>) => { data.seatPlansByClass["class-alpha"][2].id = "plan-two"; }],
    ["a duplicate seat id", (data: ReturnType<typeof cloneStrictAppData>) => { data.seatPlansByClass["class-alpha"][0].seats[1].seatId = "r1-p1-left"; }],
    ["a missing studentsByClass key", (data: ReturnType<typeof cloneStrictAppData>) => { delete data.studentsByClass["class-beta"]; }],
    ["a missing seatPlansByClass key", (data: ReturnType<typeof cloneStrictAppData>) => { delete data.seatPlansByClass["class-beta"]; }],
  ])("rejects %s", async (_label, mutate) => {
    const malformed = cloneStrictAppData();
    mutate(malformed);

    await expect(uploadCloudBackup("owner", malformed as never)).rejects.toMatchObject({
      name: "CloudBackupValidationError",
    });
  });
});
