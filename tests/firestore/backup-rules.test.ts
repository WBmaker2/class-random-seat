import { readFile } from "node:fs/promises";

import {
  RulesTestEnvironment,
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

let testEnvironment: RulesTestEnvironment;

function validBackup(overrides: Record<string, unknown> = {}) {
  return {
    schemaVersion: 1,
    savedAt: "2026-04-15T12:00:00.000Z",
    appData: {
      version: 2,
      classes: [],
      studentsByClass: {},
      seatPlansByClass: {},
      preferences: {
        language: "ko",
        timerMinutes: 5,
      },
    },
    ...overrides,
  };
}

function backupReference(uid: string) {
  return doc(testEnvironment.authenticatedContext(uid).firestore(), "users", uid, "backups", "primary");
}

beforeAll(async () => {
  testEnvironment = await initializeTestEnvironment({
    projectId: `class-random-seat-rules-${Date.now()}`,
    firestore: {
      rules: await readFile("firestore.rules", "utf8"),
    },
  });
});

afterAll(async () => {
  await testEnvironment.clearFirestore();
  await testEnvironment.cleanup();
});

describe("cloud backup Firestore rules", () => {
  it("allows an authenticated owner to write and read the primary backup", async () => {
    const reference = backupReference("owner");

    await assertSucceeds(setDoc(reference, validBackup()));
    await expect(assertSucceeds(getDoc(reference))).resolves.toMatchObject({ exists: expect.any(Function) });
  });

  it("denies a different authenticated user", async () => {
    await assertSucceeds(setDoc(backupReference("owner"), validBackup()));
    const foreignReference = doc(
      testEnvironment.authenticatedContext("not-owner").firestore(),
      "users",
      "owner",
      "backups",
      "primary",
    );

    await assertFails(getDoc(foreignReference));
    await assertFails(setDoc(foreignReference, validBackup()));
  });

  it("rejects malformed backup envelopes", async () => {
    await assertFails(
      setDoc(
        backupReference("owner"),
        validBackup({
          appData: {
            version: 2,
            classes: [],
            studentsByClass: {},
            seatPlansByClass: {},
            preferences: { language: "ko", timerMinutes: "5" },
          },
        }),
      ),
    );
  });

  it("rejects backups with unsupported app-data versions", async () => {
    await assertFails(
      setDoc(
        backupReference("owner"),
        validBackup({
          appData: {
            version: 3,
            classes: [],
            studentsByClass: {},
            seatPlansByClass: {},
            preferences: { language: "ko", timerMinutes: 5 },
          },
        }),
      ),
    );
  });

  it("rejects backups with unsupported envelope schema versions", async () => {
    await assertFails(setDoc(backupReference("owner"), validBackup({ schemaVersion: 2 })));
  });

  it("accepts version 1 and version 2 backups without timerMinutes", async () => {
    await assertSucceeds(
      setDoc(
        backupReference("legacy-owner"),
        validBackup({
          appData: {
            version: 1,
            classes: [],
            studentsByClass: {},
            seatPlansByClass: {},
            preferences: { language: "en" },
          },
        }),
      ),
    );
    await assertSucceeds(
      setDoc(
        backupReference("current-owner"),
        validBackup({
          appData: {
            version: 2,
            classes: [],
            studentsByClass: {},
            seatPlansByClass: {},
            preferences: { language: "en" },
          },
        }),
      ),
    );
  });

  it("denies every path outside the primary backup", async () => {
    const db = testEnvironment.authenticatedContext("owner").firestore();

    await assertFails(setDoc(doc(db, "users", "owner"), { displayName: "Owner" }));
    await assertFails(setDoc(doc(db, "users", "owner", "backups", "secondary"), validBackup()));
  });
});
