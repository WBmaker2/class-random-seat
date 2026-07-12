import { Language } from "./types";

const ISO_DATE_PREFIX = /^(\d{4})-(\d{2})-(\d{2})(?:T|$)/;

export function isRealDateString(value: unknown): value is string {
  if (typeof value !== "string" || !value.trim()) {
    return false;
  }

  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) {
    return false;
  }

  // Date.parse normalizes values such as February 30. Reject those calendar dates explicitly.
  const calendarParts = value.match(ISO_DATE_PREFIX);
  if (!calendarParts) {
    return true;
  }

  const [, year, month, day] = calendarParts;
  const calendarDate = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));

  return (
    calendarDate.getUTCFullYear() === Number(year) &&
    calendarDate.getUTCMonth() === Number(month) - 1 &&
    calendarDate.getUTCDate() === Number(day)
  );
}

export function formatDisplayDate(value: unknown, language: Language) {
  const fallback = language === "ko" ? "날짜 정보 없음" : "Date unavailable";

  if (!isRealDateString(value)) {
    return fallback;
  }

  try {
    return new Intl.DateTimeFormat(language === "ko" ? "ko-KR" : "en-US", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(value));
  } catch {
    return fallback;
  }
}
