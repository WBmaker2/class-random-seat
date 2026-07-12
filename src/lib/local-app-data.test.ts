import { describe, expect, it } from "vitest";

import { createEmptyAppData } from "./app-data";
import { LOCAL_RECOVERY_DATA_KEY, readRecoveryAppData, saveLocalAppData } from "./local-app-data";

describe("saveLocalAppData", () => {
  it("returns a storage-unavailable result instead of throwing when storage fails", () => {
    const throwingStorage = {
      setItem() {
        throw new Error("Storage is blocked");
      },
    };

    expect(saveLocalAppData(createEmptyAppData("ko"), throwingStorage)).toEqual({
      ok: false,
      code: "storage-unavailable",
    });
  });

  it("identifies quota errors without throwing", () => {
    const quotaStorage = {
      setItem() {
        const error = new Error("Quota exceeded");
        error.name = "QuotaExceededError";
        throw error;
      },
    };

    expect(saveLocalAppData(createEmptyAppData("en"), quotaStorage)).toEqual({
      ok: false,
      code: "quota-exceeded",
    });
  });

  it("does not mistake a generic error with a quota code for quota exhaustion", () => {
    const codeOnlyStorage = {
      setItem() {
        throw Object.assign(new Error("Generic storage failure"), { code: 22 });
      },
    };

    expect(saveLocalAppData(createEmptyAppData("en"), codeOnlyStorage)).toEqual({
      ok: false,
      code: "storage-unavailable",
    });
  });

  it("reports the UTF-8 byte length of the serialized data", () => {
    let savedValue = "";
    const storage = {
      setItem(_key: string, value: string) {
        savedValue = value;
      },
    };
    const data = {
      ...createEmptyAppData("ko"),
      classes: [
        {
          id: "class-alpha",
          name: "한글",
          memo: "",
          layoutTemplate: { rows: 1, pairsPerRow: 1 },
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
      ],
    };

    expect(saveLocalAppData(data, storage)).toEqual({
      ok: true,
      bytes: new TextEncoder().encode(savedValue).byteLength,
    });
  });

  it("distinguishes a missing recovery snapshot from corrupt or unavailable recovery storage", () => {
    expect(
      readRecoveryAppData("ko", {
        getItem() {
          return null;
        },
      }),
    ).toEqual({ status: "missing" });

    expect(
      readRecoveryAppData("ko", {
        getItem() {
          return "{broken";
        },
      }),
    ).toEqual({ status: "invalid" });

    expect(
      readRecoveryAppData("ko", {
        getItem() {
          throw new Error("Storage blocked");
        },
      }),
    ).toEqual({ status: "storage-unavailable" });

    expect(LOCAL_RECOVERY_DATA_KEY).toBe("class-random-seat-app-data-recovery");
  });

  it("migrates orphaned legacy recovery seats to anonymous data instead of treating the snapshot as corrupted", () => {
    const legacyRecovery = {
      version: 1,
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
      studentsByClass: { "class-alpha": [] },
      seatPlansByClass: {
        "class-alpha": [
          {
            id: "seatplan-alpha",
            title: "Legacy plan",
            assignmentMode: "random",
            layoutTemplate: { rows: 1, pairsPerRow: 1 },
            seats: [
              { seatId: "r1-p1-left", row: 1, pair: 1, side: "left", studentId: "student-deleted", studentName: "Deleted", gender: "female" },
              { seatId: "r1-p1-right", row: 1, pair: 1, side: "right", studentId: null, studentName: null, gender: null },
            ],
            createdAt: "2026-07-12T00:00:00.000Z",
            updatedAt: "2026-07-12T00:00:00.000Z",
          },
        ],
      },
      preferences: { language: "ko" },
    };

    const result = readRecoveryAppData("ko", {
      getItem() {
        return JSON.stringify(legacyRecovery);
      },
    });

    expect(result).toMatchObject({
      status: "available",
      appData: {
        version: 2,
        seatPlansByClass: {
          "class-alpha": [
            {
              seats: expect.arrayContaining([
                expect.objectContaining({ studentId: null, studentName: null, gender: null }),
              ]),
            },
          ],
        },
      },
    });
  });
});
