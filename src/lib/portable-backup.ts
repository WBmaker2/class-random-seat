import { normalizeAppData } from "./app-data";
import { isRealDateString } from "./date";
import { StrictAppDataValidationError, validateStrictAppData } from "./strict-app-data";
import { Language, LocalAppData } from "./types";

export interface PortableBackup {
  schemaVersion: 1;
  savedAt: string;
  appData: LocalAppData;
}

export type PortableBackupParseErrorCode =
  | "invalid-json"
  | "malformed-backup"
  | "unsupported-schema";

export class PortableBackupParseError extends Error {
  constructor(public readonly code: PortableBackupParseErrorCode) {
    super(code);
    this.name = "PortableBackupParseError";
  }
}

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactKeys(value: UnknownRecord, expectedKeys: string[]) {
  const keys = Object.keys(value);

  return keys.length === expectedKeys.length && keys.every((key) => expectedKeys.includes(key));
}

function toPortableAppData(raw: unknown, fallbackLanguage: Language) {
  try {
    const validated = validateStrictAppData(raw);

    return normalizeAppData(validated.appData, fallbackLanguage);
  } catch (error) {
    if (error instanceof StrictAppDataValidationError) {
      throw new PortableBackupParseError("malformed-backup");
    }

    throw error;
  }
}

export function createPortableBackup(appData: LocalAppData, savedAt = new Date().toISOString()): PortableBackup {
  return {
    schemaVersion: 1,
    savedAt,
    appData: toPortableAppData(appData, appData.preferences.language),
  };
}

export function parsePortableBackup(raw: string, fallbackLanguage: Language): PortableBackup {
  let parsed: unknown;

  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new PortableBackupParseError("invalid-json");
  }

  if (!isRecord(parsed)) {
    throw new PortableBackupParseError("malformed-backup");
  }

  if ("schemaVersion" in parsed) {
    if (parsed.schemaVersion !== 1) {
      throw new PortableBackupParseError("unsupported-schema");
    }

    if (
      !hasExactKeys(parsed, ["schemaVersion", "savedAt", "appData"]) ||
      !isRealDateString(parsed.savedAt)
    ) {
      throw new PortableBackupParseError("malformed-backup");
    }

    return {
      schemaVersion: 1,
      savedAt: parsed.savedAt,
      appData: toPortableAppData(parsed.appData, fallbackLanguage),
    };
  }

  const appData = toPortableAppData(parsed, fallbackLanguage);

  return {
    schemaVersion: 1,
    savedAt: appData.preferences.lastBackupAt ?? new Date().toISOString(),
    appData,
  };
}
