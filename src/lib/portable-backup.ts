import { normalizeAppData } from "./app-data";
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

function hasAppDataStructure(value: unknown): value is UnknownRecord {
  return (
    isRecord(value) &&
    typeof value.version === "number" &&
    Array.isArray(value.classes) &&
    isRecord(value.studentsByClass) &&
    isRecord(value.seatPlansByClass) &&
    isRecord(value.preferences)
  );
}

function isLegacyAppData(value: unknown): value is UnknownRecord {
  return isRecord(value) && typeof value.version === "number" && Array.isArray(value.classes);
}

export function createPortableBackup(appData: LocalAppData, savedAt = new Date().toISOString()): PortableBackup {
  return {
    schemaVersion: 1,
    savedAt,
    appData: normalizeAppData(appData, appData.preferences.language),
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

    if (typeof parsed.savedAt !== "string" || !parsed.savedAt || !hasAppDataStructure(parsed.appData)) {
      throw new PortableBackupParseError("malformed-backup");
    }

    return {
      schemaVersion: 1,
      savedAt: parsed.savedAt,
      appData: normalizeAppData(parsed.appData, fallbackLanguage),
    };
  }

  if (!isLegacyAppData(parsed)) {
    throw new PortableBackupParseError("malformed-backup");
  }

  const appData = normalizeAppData(parsed, fallbackLanguage);

  return {
    schemaVersion: 1,
    savedAt: appData.preferences.lastBackupAt ?? new Date().toISOString(),
    appData,
  };
}
