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
});
