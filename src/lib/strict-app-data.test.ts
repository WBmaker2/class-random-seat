import { describe, expect, it } from "vitest";

import { StrictAppDataValidationError, validateStrictAppData } from "./strict-app-data";

function createStrictAppData() {
  const timestamp = "2026-07-12T00:00:00.000Z";
  const classId = "class-alpha";
  const studentId = "student-kim";

  return {
    version: 2,
    classes: [
      {
        id: classId,
        name: "Alpha",
        memo: "",
        layoutTemplate: { rows: 1, pairsPerRow: 1 },
        lastViewedSeatPlanId: "seatplan-alpha",
        createdAt: timestamp,
        updatedAt: timestamp,
      },
    ],
    studentsByClass: {
      [classId]: [
        {
          id: studentId,
          name: "Kim",
          gender: "male",
          createdAt: timestamp,
          updatedAt: timestamp,
        },
      ],
    },
    seatPlansByClass: {
      [classId]: [
        {
          id: "seatplan-alpha",
          title: "Plan A",
          assignmentMode: "random",
          layoutTemplate: { rows: 1, pairsPerRow: 1 },
          seats: [
            {
              seatId: "r1-p1-left",
              row: 1,
              pair: 1,
              side: "left",
              studentId,
              studentName: "Kim",
              gender: "male",
            },
            {
              seatId: "r1-p1-right",
              row: 1,
              pair: 1,
              side: "right",
              studentId: null,
              studentName: null,
              gender: null,
            },
          ],
          createdAt: timestamp,
          updatedAt: timestamp,
        },
      ],
    },
    preferences: {
      language: "ko",
      recentClassId: classId,
      timerMinutes: 5,
    },
  };
}

describe("validateStrictAppData", () => {
  it("accepts complete version 1 and 2 app-data payloads without normalization", () => {
    const current = createStrictAppData();
    const legacy = { ...current, version: 1 };

    expect(validateStrictAppData(current).appData).toBe(current);
    expect(validateStrictAppData(legacy).version).toBe(1);
  });

  it.each([
    ["a malformed student in the middle", (data: ReturnType<typeof createStrictAppData>) => {
      data.studentsByClass["class-alpha"].push({ ...data.studentsByClass["class-alpha"][0], gender: "other" });
    }],
    ["an orphan class-map key", (data: ReturnType<typeof createStrictAppData>) => {
      Object.assign(data.studentsByClass, { orphan: [] });
    }],
    ["a duplicate student id", (data: ReturnType<typeof createStrictAppData>) => {
      data.studentsByClass["class-alpha"].push({ ...data.studentsByClass["class-alpha"][0] });
    }],
    ["a missing student reference", (data: ReturnType<typeof createStrictAppData>) => {
      data.seatPlansByClass["class-alpha"][0].seats[0].studentId = "student-missing";
    }],
    ["an inconsistent historical empty seat", (data: ReturnType<typeof createStrictAppData>) => {
      data.seatPlansByClass["class-alpha"][0].seats[1].studentName = "Leaked name";
    }],
    ["a non-existent calendar date", (data: ReturnType<typeof createStrictAppData>) => {
      data.classes[0].createdAt = "2026-02-30T00:00:00.000Z";
    }],
    ["an invalid nested student timestamp", (data: ReturnType<typeof createStrictAppData>) => {
      data.studentsByClass["class-alpha"][0].updatedAt = "not-a-date";
    }],
    ["a noncanonical nested student timestamp", (data: ReturnType<typeof createStrictAppData>) => {
      data.studentsByClass["class-alpha"][0].updatedAt = "March 3, 2026";
    }],
    ["an invalid optional preference timestamp", (data: ReturnType<typeof createStrictAppData>) => {
      data.preferences.lastRestoreAt = "2026-13-01T00:00:00.000Z";
    }],
  ])("rejects %s instead of normalizing it away", (_label, corrupt) => {
    const data = createStrictAppData();
    corrupt(data);

    expect(() => validateStrictAppData(data)).toThrow(StrictAppDataValidationError);
  });
});
