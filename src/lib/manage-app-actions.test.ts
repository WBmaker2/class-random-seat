import { afterEach, describe, expect, it, vi } from "vitest";

import { createEmptyAppData } from "@/lib/app-data";
import { CloudBackupEnvelope, ClassroomRecord, StudentRecord } from "@/lib/types";

import {
  buildRestoredAppData,
  applyOneShotRecovery,
  consumeRecoverySnapshot,
  createRecoverySnapshot,
  removeClassroom,
  removeSeatPlan,
  removeStudentPermanently,
  removeStudentFromClass,
  scrubRecoverySnapshotForDestructiveUpdate,
  restoreRecoverySnapshot,
  resolveDialogFocusTarget,
  withCloudBackupTimestamp,
} from "./manage-app-actions";

function createClassroom(overrides: Partial<ClassroomRecord> = {}): ClassroomRecord {
  return {
    id: "class-alpha",
    name: "Class Alpha",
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
    name: "Kim",
    gender: "male",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("manage-app-actions", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("adds a fresh restore timestamp when applying a cloud backup", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-15T12:30:00.000Z"));

    const backup: CloudBackupEnvelope = {
      schemaVersion: 1,
      savedAt: "2026-04-15T12:00:00.000Z",
      appData: {
        ...createEmptyAppData("ko"),
        classes: [createClassroom({ id: "class-restore", name: "Restored Class" })],
        studentsByClass: {
          "class-restore": [createStudent({ id: "student-restore", name: "Lee" })],
        },
        seatPlansByClass: {
          "class-restore": [],
        },
        preferences: {
          language: "ko",
          recentClassId: "class-restore",
        },
      },
    };

    expect(buildRestoredAppData(backup)).toEqual({
      ...backup.appData,
      preferences: {
        ...backup.appData.preferences,
        lastRestoreAt: "2026-04-15T12:30:00.000Z",
      },
    });
  });

  it("removes a student only from the confirmed class", () => {
    const appData = {
      ...createEmptyAppData("en"),
      classes: [
        createClassroom({ id: "class-alpha", name: "Alpha" }),
        createClassroom({ id: "class-beta", name: "Beta" }),
      ],
      studentsByClass: {
        "class-alpha": [
          createStudent({ id: "student-alpha", name: "Kim" }),
          createStudent({ id: "student-other", name: "Park" }),
        ],
        "class-beta": [createStudent({ id: "student-beta", name: "Lee" })],
      },
      seatPlansByClass: {
        "class-alpha": [],
        "class-beta": [],
      },
      preferences: {
        language: "en" as const,
        recentClassId: "class-alpha",
      },
    };

    expect(removeStudentFromClass(appData, "class-alpha", "student-alpha")).toEqual({
      ...appData,
      studentsByClass: {
        "class-alpha": [createStudent({ id: "student-other", name: "Park" })],
        "class-beta": [createStudent({ id: "student-beta", name: "Lee" })],
      },
    });
  });

  it("permanently removes a student and anonymizes every historical assignment", () => {
    const appData = {
      ...createEmptyAppData("ko"),
      classes: [createClassroom()],
      studentsByClass: {
        "class-alpha": [createStudent()],
      },
      seatPlansByClass: {
        "class-alpha": [
          {
            id: "seatplan-first",
            title: "First plan",
            assignmentMode: "random" as const,
            layoutTemplate: { rows: 1, pairsPerRow: 1 },
            seats: [
              {
                seatId: "seat-1",
                row: 0,
                pair: 0,
                side: "left" as const,
                studentId: "student-alpha",
                studentName: "Kim",
                gender: "male" as const,
              },
            ],
            createdAt: "2026-01-01T00:00:00.000Z",
            updatedAt: "2026-01-01T00:00:00.000Z",
          },
          {
            id: "seatplan-second",
            title: "Second plan",
            assignmentMode: "random" as const,
            layoutTemplate: { rows: 1, pairsPerRow: 1 },
            seats: [
              {
                seatId: "seat-1",
                row: 0,
                pair: 0,
                side: "left" as const,
                studentId: "student-alpha",
                studentName: "Kim",
                gender: "male" as const,
              },
            ],
            createdAt: "2026-01-02T00:00:00.000Z",
            updatedAt: "2026-01-02T00:00:00.000Z",
          },
        ],
      },
      preferences: { language: "ko" as const, recentClassId: "class-alpha", timerMinutes: 5 },
    };

    const result = removeStudentPermanently(appData, "class-alpha", "student-alpha");

    expect(result.studentsByClass["class-alpha"]).not.toContainEqual(
      expect.objectContaining({ id: "student-alpha" }),
    );
    expect(result.seatPlansByClass["class-alpha"].flatMap((plan) => plan.seats)).toEqual([
      expect.objectContaining({ studentId: null, studentName: null, gender: null }),
      expect.objectContaining({ studentId: null, studentName: null, gender: null }),
    ]);
  });

  it("removes every map owned by a classroom and selects a remaining classroom", () => {
    const appData = {
      ...createEmptyAppData("en"),
      classes: [createClassroom(), createClassroom({ id: "class-beta", name: "Beta" })],
      studentsByClass: {
        "class-alpha": [createStudent()],
        "class-beta": [createStudent({ id: "student-beta" })],
      },
      seatPlansByClass: {
        "class-alpha": [],
        "class-beta": [],
      },
      preferences: { language: "en" as const, recentClassId: "class-alpha", timerMinutes: 5 },
    };

    expect(removeClassroom(appData, "class-alpha")).toEqual({
      ...appData,
      classes: [createClassroom({ id: "class-beta", name: "Beta" })],
      studentsByClass: { "class-beta": [createStudent({ id: "student-beta" })] },
      seatPlansByClass: { "class-beta": [] },
      preferences: { language: "en", recentClassId: "class-beta", timerMinutes: 5 },
    });
  });

  it("falls back to a remaining seat plan when the last viewed plan is deleted", () => {
    const firstPlan = {
      id: "seatplan-first",
      title: "First",
      assignmentMode: "random" as const,
      layoutTemplate: { rows: 1, pairsPerRow: 1 },
      seats: [],
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };
    const secondPlan = { ...firstPlan, id: "seatplan-second", title: "Second" };
    const appData = {
      ...createEmptyAppData("ko"),
      classes: [createClassroom({ lastViewedSeatPlanId: "seatplan-second" })],
      studentsByClass: { "class-alpha": [] },
      seatPlansByClass: { "class-alpha": [firstPlan, secondPlan] },
      preferences: { language: "ko" as const, recentClassId: "class-alpha", timerMinutes: 5 },
    };

    const result = removeSeatPlan(appData, "class-alpha", "seatplan-second");

    expect(result.seatPlansByClass["class-alpha"]).toEqual([firstPlan]);
    expect(result.classes[0].lastViewedSeatPlanId).toBe("seatplan-first");
  });

  it("creates a non-throwing recovery snapshot and restores its normalized data", () => {
    const values = new Map<string, string>();
    const storage = {
      getItem(key: string) {
        return values.get(key) ?? null;
      },
      setItem(key: string, value: string) {
        values.set(key, value);
      },
    };
    vi.stubGlobal("window", { localStorage: storage });
    const appData = {
      ...createEmptyAppData("ko"),
      classes: [createClassroom()],
      studentsByClass: { "class-alpha": [] },
      seatPlansByClass: { "class-alpha": [] },
      preferences: { language: "ko" as const, recentClassId: "class-alpha", timerMinutes: 5 },
    };

    expect(createRecoverySnapshot(appData)).toEqual({
      ok: true,
      bytes: new TextEncoder().encode(JSON.stringify(appData)).byteLength,
    });
    expect(restoreRecoverySnapshot("en")).toEqual(appData);
  });

  it("returns null instead of throwing when a recovery snapshot is unavailable", () => {
    vi.stubGlobal("window", { localStorage: { getItem: () => "{broken" } });

    expect(restoreRecoverySnapshot("en")).toBeNull();
  });

  it("preserves recovery bytes after a failed primary write and consumes them only after applying", () => {
    const values = new Map<string, string>();
    const storage = {
      getItem(key: string) {
        return values.get(key) ?? null;
      },
      setItem(key: string, value: string) {
        values.set(key, value);
      },
      removeItem(key: string) {
        values.delete(key);
      },
    };
    vi.stubGlobal("window", { localStorage: storage });
    const recovery = {
      ...createEmptyAppData("ko"),
      classes: [createClassroom({ name: "Recovery target" })],
      studentsByClass: { "class-alpha": [] },
      seatPlansByClass: { "class-alpha": [] },
      preferences: { language: "ko" as const, recentClassId: "class-alpha", timerMinutes: 5 },
    };
    const rawRecovery = JSON.stringify(recovery, null, 2);
    storage.setItem("class-random-seat-app-data-recovery", rawRecovery);
    const events: string[] = [];

    const failed = applyOneShotRecovery(
      restoreRecoverySnapshot("ko") as typeof recovery,
      () => {
        events.push("persist");
        return { ok: false, code: "quota-exceeded" };
      },
      () => events.push("apply"),
      () => {
        events.push("consume");
        return consumeRecoverySnapshot();
      },
    );

    expect(failed).toMatchObject({ ok: false });
    expect(events).toEqual(["persist"]);
    expect(storage.getItem("class-random-seat-app-data-recovery")).toBe(rawRecovery);

    const succeeded = applyOneShotRecovery(
      restoreRecoverySnapshot("ko") as typeof recovery,
      () => {
        events.push("persist");
        return { ok: true, bytes: 10 };
      },
      (restored) => {
        events.push("apply");
        expect(restored.classes[0].name).toBe("Recovery target");
      },
      () => {
        events.push("consume");
        return consumeRecoverySnapshot();
      },
    );

    expect(succeeded).toMatchObject({ ok: true, recoveryConsumed: true });
    expect(events).toEqual(["persist", "persist", "apply", "consume"]);
    expect(storage.getItem("class-random-seat-app-data-recovery")).toBeNull();
  });

  it("scrubs every destructive change from an existing recovery snapshot before the primary delete", () => {
    const recovery = {
      ...createEmptyAppData("ko"),
      classes: [createClassroom()],
      studentsByClass: { "class-alpha": [createStudent()] },
      seatPlansByClass: {
        "class-alpha": [
          {
            id: "seatplan-alpha",
            title: "Snapshot",
            assignmentMode: "random" as const,
            layoutTemplate: { rows: 1, pairsPerRow: 1 },
            seats: [
              { seatId: "r1-p1-left", row: 1, pair: 1, side: "left" as const, studentId: "student-alpha", studentName: "Kim", gender: "male" as const },
              { seatId: "r1-p1-right", row: 1, pair: 1, side: "right" as const, studentId: null, studentName: null, gender: null },
            ],
            createdAt: "2026-01-01T00:00:00.000Z",
            updatedAt: "2026-01-01T00:00:00.000Z",
          },
        ],
      },
      preferences: { language: "ko" as const, recentClassId: "class-alpha", timerMinutes: 5 },
    };
    let saved: typeof recovery | null = null;

    const result = scrubRecoverySnapshotForDestructiveUpdate(
      () => ({ status: "available" as const, appData: recovery }),
      (next) => {
        saved = next as typeof recovery;
        return { ok: true, bytes: 1 };
      },
      (snapshot) => removeStudentPermanently(snapshot, "class-alpha", "student-alpha"),
    );

    expect(result).toEqual({ ok: true, recoveryPresent: true });
    expect(saved?.studentsByClass["class-alpha"]).toEqual([]);
    expect(saved?.seatPlansByClass["class-alpha"][0].seats[0]).toMatchObject({
      studentId: null,
      studentName: null,
      gender: null,
    });
  });

  it.each([
    ["class", (snapshot: ReturnType<typeof createEmptyAppData>) => removeClassroom(snapshot, "class-alpha")],
    ["seat plan", (snapshot: ReturnType<typeof createEmptyAppData>) => removeSeatPlan(snapshot, "class-alpha", "seatplan-alpha")],
  ])("persists a %s delete to the recovery snapshot before allowing the primary delete", (_label, deleteFromSnapshot) => {
    const recovery = {
      ...createEmptyAppData("ko"),
      classes: [createClassroom()],
      studentsByClass: { "class-alpha": [createStudent()] },
      seatPlansByClass: { "class-alpha": [] },
      preferences: { language: "ko" as const, recentClassId: "class-alpha", timerMinutes: 5 },
    };
    let saved: typeof recovery | null = null;

    const result = scrubRecoverySnapshotForDestructiveUpdate(
      () => ({ status: "available" as const, appData: recovery }),
      (next) => {
        saved = next as typeof recovery;
        return { ok: true, bytes: 1 };
      },
      deleteFromSnapshot,
    );

    expect(result).toEqual({ ok: true, recoveryPresent: true });
    if (_label === "class") {
      expect(saved?.classes).toEqual([]);
    } else {
      expect(saved?.seatPlansByClass["class-alpha"]).toEqual([]);
    }
  });

  it.each([
    ["corrupted recovery", () => ({ status: "invalid" as const })],
    ["unavailable recovery storage", () => ({ status: "storage-unavailable" as const })],
  ])("blocks a destructive change when %s cannot be safely scrubbed", (_label, readRecovery) => {
    const persistPrimary = vi.fn();
    const result = scrubRecoverySnapshotForDestructiveUpdate(
      readRecovery,
      () => ({ ok: true, bytes: 1 }),
      (snapshot) => removeClassroom(snapshot, "class-alpha"),
    );

    expect(result).toEqual({ ok: false });
    expect(persistPrimary).not.toHaveBeenCalled();
  });

  it("blocks a destructive change when the scrubbed recovery cannot be persisted", () => {
    const result = scrubRecoverySnapshotForDestructiveUpdate(
      () => ({ status: "available" as const, appData: createEmptyAppData("ko") }),
      () => ({ ok: false as const, code: "quota-exceeded" as const }),
      (snapshot) => removeSeatPlan(snapshot, "class-alpha", "seatplan-alpha"),
    );

    expect(result).toEqual({ ok: false });
  });

  it("falls back to a safe focus target when the original trigger was removed", () => {
    const trigger = { isConnected: false } as HTMLElement;
    const fallback = { isConnected: true } as HTMLElement;

    expect(resolveDialogFocusTarget(trigger, fallback)).toBe(fallback);
  });

  it("preserves an intervening edit when a deferred cloud backup marks its completion", async () => {
    let releaseUpload: (() => void) | null = null;
    const upload = new Promise<void>((resolve) => {
      releaseUpload = resolve;
    });
    let current = {
      ...createEmptyAppData("ko"),
      classes: [createClassroom()],
      studentsByClass: { "class-alpha": [] },
      seatPlansByClass: { "class-alpha": [] },
      preferences: { language: "ko" as const, recentClassId: "class-alpha", timerMinutes: 5 },
    };
    const startedBackup = { ...current, preferences: { ...current.preferences, lastBackupAt: "2026-07-12T09:00:00.000Z" } };
    const completeBackup = (async () => {
      await upload;
      current = withCloudBackupTimestamp(current, startedBackup.preferences.lastBackupAt);
    })();

    current = {
      ...current,
      studentsByClass: {
        ...current.studentsByClass,
        "class-alpha": [createStudent({ id: "student-in-flight", name: "In-flight edit" })],
      },
    };
    releaseUpload?.();
    await completeBackup;

    expect(current.studentsByClass["class-alpha"]).toEqual([
      expect.objectContaining({ id: "student-in-flight", name: "In-flight edit" }),
    ]);
    expect(current.preferences.lastBackupAt).toBe("2026-07-12T09:00:00.000Z");
  });
});
