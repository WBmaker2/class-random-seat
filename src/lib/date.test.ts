import { describe, expect, it } from "vitest";

import { formatDisplayDate, isRealDateString } from "./date";

describe("date helpers", () => {
  it.each([
    "0",
    "1",
    "March 3, 2026",
    "2026-03-03",
    "2026-03-03T12:34:56.789+09:00",
    "2026-03-03T12:34:56Z",
    "2026-03-03T12:34:56.789",
    "2026-02-30T12:00:00.000Z",
    "2026-03-03T24:00:00.000Z",
    "not-a-date",
  ])("rejects noncanonical or impossible persisted timestamp %s", (value) => {
    expect(isRealDateString(value)).toBe(false);
  });

  it("accepts only a canonical UTC ISO timestamp", () => {
    expect(isRealDateString("2026-07-12T12:00:00.000Z")).toBe(true);
  });

  it("returns a stable localized fallback instead of throwing for invalid display values", () => {
    expect(formatDisplayDate("not-a-date", "ko")).toBe("날짜 정보 없음");
    expect(formatDisplayDate(undefined, "en")).toBe("Date unavailable");
  });
});
