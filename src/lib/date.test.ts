import { describe, expect, it } from "vitest";

import { formatDisplayDate, isRealDateString } from "./date";

describe("date helpers", () => {
  it("rejects impossible and unparsable date strings", () => {
    expect(isRealDateString("2026-02-30T12:00:00.000Z")).toBe(false);
    expect(isRealDateString("not-a-date")).toBe(false);
    expect(isRealDateString("2026-07-12T12:00:00.000Z")).toBe(true);
  });

  it("returns a stable localized fallback instead of throwing for invalid display values", () => {
    expect(formatDisplayDate("not-a-date", "ko")).toBe("날짜 정보 없음");
    expect(formatDisplayDate(undefined, "en")).toBe("Date unavailable");
  });
});
