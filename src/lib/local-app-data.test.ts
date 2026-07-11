import { describe, expect, it } from "vitest";

import { createEmptyAppData } from "./app-data";
import { saveLocalAppData } from "./local-app-data";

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
});
