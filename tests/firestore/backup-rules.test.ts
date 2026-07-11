import { readFile } from "node:fs/promises";

import {
  RulesTestEnvironment,
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from "@firebase/rules-unit-testing";
import { deleteDoc, doc, getDoc, setDoc } from "firebase/firestore";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

let testEnvironment: RulesTestEnvironment;

function validBackup(overrides: Record<string, unknown> = {}) {
  return {
    schemaVersion: 2,
    savedAt: "2026-04-15T12:00:00.000Z",
    appDataVersion: 2,
    timerMinutes: 5,
    payload: '{"version":2}',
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

beforeEach(async () => {
  await testEnvironment.clearFirestore();
});

afterAll(async () => {
  await testEnvironment.cleanup();
});

describe("cloud backup Firestore rules", () => {
  it("allows the owner to create, get, update, and delete the primary backup", async () => {
    const reference = backupReference("owner");

    await assertSucceeds(setDoc(reference, validBackup()));
    await expect(assertSucceeds(getDoc(reference))).resolves.toMatchObject({ exists: expect.any(Function) });
    await assertSucceeds(setDoc(reference, validBackup({ timerMinutes: 10 })));
    await assertSucceeds(deleteDoc(reference));
  });

  it("denies unauthenticated access", async () => {
    const reference = doc(
      testEnvironment.unauthenticatedContext().firestore(),
      "users",
      "owner",
      "backups",
      "primary",
    );

    await assertFails(getDoc(reference));
    await assertFails(setDoc(reference, validBackup()));
    await assertFails(deleteDoc(reference));
  });

  it("denies a foreign user", async () => {
    await assertSucceeds(setDoc(backupReference("owner"), validBackup()));
    const reference = doc(
      testEnvironment.authenticatedContext("not-owner").firestore(),
      "users",
      "owner",
      "backups",
      "primary",
    );

    await assertFails(getDoc(reference));
    await assertFails(setDoc(reference, validBackup()));
    await assertFails(deleteDoc(reference));
  });

  it("denies every path outside the primary backup", async () => {
    const db = testEnvironment.authenticatedContext("owner").firestore();

    await assertFails(setDoc(doc(db, "users", "owner"), { displayName: "Owner" }));
    await assertFails(setDoc(doc(db, "users", "owner", "backups", "secondary"), validBackup()));
  });

  it("denies an owner get outside the primary backup path", async () => {
    const reference = doc(
      testEnvironment.authenticatedContext("owner").firestore(),
      "users",
      "owner",
      "backups",
      "secondary",
    );

    await assertFails(getDoc(reference));
  });

  it("denies an owner delete outside the primary backup path", async () => {
    const reference = doc(
      testEnvironment.authenticatedContext("owner").firestore(),
      "users",
      "owner",
      "backups",
      "secondary",
    );

    await assertFails(deleteDoc(reference));
  });

  it.each([
    ["unexpected metadata", validBackup({ extra: true })],
    ["unsupported schema", validBackup({ schemaVersion: 3 })],
    ["unsupported app-data version", validBackup({ appDataVersion: 3 })],
    ["out-of-range timer", validBackup({ timerMinutes: 100 })],
    ["oversized payload", validBackup({ payload: "x".repeat(900 * 1024 + 1) })],
  ])("denies %s", async (_label, backup) => {
    await assertFails(setDoc(backupReference("owner"), backup));
  });

  it("denies a new schema v1 backup write", async () => {
    await assertFails(
      setDoc(backupReference("owner"), {
        schemaVersion: 1,
        savedAt: "2026-04-15T12:00:00.000Z",
        appData: { version: 1, classes: [], studentsByClass: {}, seatPlansByClass: {}, preferences: { language: "ko" } },
      }),
    );
  });

  it("allows an owner to read a legacy schema v1 object seeded with rules disabled", async () => {
    await testEnvironment.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), "users", "owner", "backups", "primary"), {
        schemaVersion: 1,
        savedAt: "2026-04-15T12:00:00.000Z",
        appData: { version: 1, classes: [], studentsByClass: {}, seatPlansByClass: {}, preferences: { language: "ko" } },
      });
    });

    await expect(assertSucceeds(getDoc(backupReference("owner")))).resolves.toMatchObject({
      exists: expect.any(Function),
    });
  });
});
