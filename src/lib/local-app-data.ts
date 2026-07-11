import { createEmptyAppData, normalizeAppData } from "./app-data";
import { Language, LocalAppData, PersistenceErrorCode, PersistenceResult } from "./types";

export const LOCAL_APP_DATA_KEY = "class-random-seat-app-data";
export const LOCAL_RECOVERY_DATA_KEY = "class-random-seat-app-data-recovery";

type LocalStorageWriter = Pick<Storage, "setItem">;

function getLocalStorage(): Storage | null {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function getUtf8ByteLength(value: string) {
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(value).byteLength;
  }

  return unescape(encodeURIComponent(value)).length;
}

function getPersistenceErrorCode(error: unknown): PersistenceErrorCode {
  if (typeof error !== "object" || error === null || !("name" in error)) {
    return "storage-unavailable";
  }

  const name = error.name;
  const code = "code" in error ? error.code : undefined;
  const isKnownQuotaError =
    name === "QuotaExceededError" || name === "NS_ERROR_DOM_QUOTA_REACHED";
  const hasKnownQuotaCode = code === undefined || code === 22 || code === 1014;

  if (isKnownQuotaError && hasKnownQuotaCode) {
    return "quota-exceeded";
  }

  return "storage-unavailable";
}

export function loadLocalAppData(language: Language) {
  if (typeof window === "undefined") {
    return createEmptyAppData(language);
  }

  try {
    const storage = getLocalStorage();
    const rawValue = storage?.getItem(LOCAL_APP_DATA_KEY);

    if (!rawValue) {
      return createEmptyAppData(language);
    }

    return normalizeAppData(JSON.parse(rawValue), language);
  } catch {
    return createEmptyAppData(language);
  }
}

export function saveLocalAppData(
  data: LocalAppData,
  storage: LocalStorageWriter | null = getLocalStorage(),
): PersistenceResult {
  if (!storage) {
    return { ok: false, code: "storage-unavailable" };
  }

  try {
    const serializedData = JSON.stringify(data);
    const bytes = getUtf8ByteLength(serializedData);

    storage.setItem(LOCAL_APP_DATA_KEY, serializedData);

    return { ok: true, bytes };
  } catch (error) {
    return { ok: false, code: getPersistenceErrorCode(error) };
  }
}

export function createLocalId(prefix: string) {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `${prefix}-${crypto.randomUUID()}`;
  }

  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}
