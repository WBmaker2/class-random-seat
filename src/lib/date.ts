import { Language } from "./types";

const CANONICAL_UTC_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

export function isRealDateString(value: unknown): value is string {
  if (typeof value !== "string" || !CANONICAL_UTC_TIMESTAMP.test(value)) {
    return false;
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return false;
  }

  return date.toISOString() === value;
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
