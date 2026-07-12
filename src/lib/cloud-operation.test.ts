import { describe, expect, it } from "vitest";

import { createCloudOperationGuard } from "./cloud-operation";

describe("cloud operation guard", () => {
  it("ignores a stale completion after an account change or a newer operation", () => {
    const guard = createCloudOperationGuard();
    guard.setCurrentUser("teacher-one");
    const firstUpload = guard.begin("teacher-one");
    const newerDownload = guard.begin("teacher-one");

    expect(guard.isCurrent(firstUpload)).toBe(false);
    expect(guard.isCurrent(newerDownload)).toBe(true);

    guard.setCurrentUser("teacher-two");
    expect(guard.isCurrent(newerDownload)).toBe(false);

    const secondAccountDownload = guard.begin("teacher-two");
    expect(guard.isCurrent(secondAccountDownload)).toBe(true);

    guard.invalidate();
    expect(guard.isCurrent(secondAccountDownload)).toBe(false);
  });
});
