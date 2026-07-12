import { createEmptyAppData, normalizeAppData } from "./app-data";
import { Language, LocalAppData, PersistenceErrorCode, PersistenceResult } from "./types";

export const LOCAL_APP_DATA_KEY = "class-random-seat-app-data";
export const LOCAL_RECOVERY_DATA_KEY = "class-random-seat-app-data-recovery";

type LocalStorageReader = Pick<Storage, "getItem">;
type LocalStorageWriter = Pick<Storage, "setItem">;
type LocalStorageRemover = Pick<Storage, "removeItem">;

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
  return saveAppData(data, LOCAL_APP_DATA_KEY, storage);
}

export function saveRecoveryAppData(
  data: LocalAppData,
  storage: LocalStorageWriter | null = getLocalStorage(),
): PersistenceResult {
  return saveAppData(data, LOCAL_RECOVERY_DATA_KEY, storage);
}

export function clearRecoveryAppData(
  storage: LocalStorageRemover | null = getLocalStorage(),
): PersistenceResult {
  if (!storage) {
    return { ok: false, code: "storage-unavailable" };
  }

  try {
    storage.removeItem(LOCAL_RECOVERY_DATA_KEY);
    return { ok: true, bytes: 0 };
  } catch (error) {
    return { ok: false, code: getPersistenceErrorCode(error) };
  }
}

function saveAppData(
  data: LocalAppData,
  storageKey: string,
  storage: LocalStorageWriter | null,
): PersistenceResult {
  if (!storage) {
    return { ok: false, code: "storage-unavailable" };
  }

  try {
    const serializedData = JSON.stringify(data);
    const bytes = getUtf8ByteLength(serializedData);

    storage.setItem(storageKey, serializedData);

    return { ok: true, bytes };
  } catch (error) {
    return { ok: false, code: getPersistenceErrorCode(error) };
  }
}

export function loadRecoveryAppData(
  language: Language,
  storage: LocalStorageReader | null = getLocalStorage(),
): LocalAppData | null {
  if (!storage) {
    return null;
  }

  try {
    const rawValue = storage.getItem(LOCAL_RECOVERY_DATA_KEY);

    return rawValue ? normalizeAppData(JSON.parse(rawValue), language) : null;
  } catch {
    return null;
  }
}

export function createLocalId(prefix: string) {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `${prefix}-${crypto.randomUUID()}`;
  }

  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}
