import { doc, getDoc, setDoc } from "firebase/firestore";

import { anonymizeOrphanedSeatAssignments, normalizeAppData } from "@/lib/app-data";
import { isRealDateString } from "@/lib/date";
import { getFirebaseDb } from "@/lib/firebase/client";
import {
  StrictAppDataValidationError,
  ValidatedStrictAppData,
  validateStrictAppData,
} from "@/lib/strict-app-data";
import { CloudBackupEnvelope, Language, LocalAppData } from "@/lib/types";

export const CLOUD_BACKUP_SCHEMA_VERSION = 2;
export const MAX_CLOUD_BACKUP_BYTES = 900 * 1024;

type UnknownRecord = Record<string, unknown>;
type ValidatedAppData = ValidatedStrictAppData;

export class CloudBackupTooLargeError extends Error {
  constructor(
    readonly bytes: number,
    readonly limit = MAX_CLOUD_BACKUP_BYTES,
  ) {
    super(`Cloud backup exceeds the ${limit}-byte limit.`);
    this.name = "CloudBackupTooLargeError";
  }
}

export class CloudBackupValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CloudBackupValidationError";
  }
}

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isIntegerInRange(value: unknown, minimum: number, maximum: number) {
  return typeof value === "number" && Number.isInteger(value) && value >= minimum && value <= maximum;
}

function hasExactKeys(value: UnknownRecord, allowedKeys: string[], requiredKeys = allowedKeys) {
  const keys = Object.keys(value);

  return keys.every((key) => allowedKeys.includes(key)) && requiredKeys.every((key) => key in value);
}

function invalid(message: string): never {
  throw new CloudBackupValidationError(message);
}

function validateAppData(raw: unknown): ValidatedAppData {
  try {
    return validateStrictAppData(raw);
  } catch (error) {
    if (error instanceof StrictAppDataValidationError) {
      invalid(error.message);
    }

    throw error;
  }
}

function getNow() {
  return new Date().toISOString();
}

function getDbOrThrow() {
  const db = getFirebaseDb();

  if (!db) {
    throw new Error("Firebase is not configured.");
  }

  return db;
}

function backupDoc(uid: string) {
  return doc(getDbOrThrow(), "users", uid, "backups", "primary");
}

function getUtf8ByteLength(value: string) {
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(value).byteLength;
  }

  return unescape(encodeURIComponent(value)).length;
}

export function assertCloudBackupPayloadSize(payload: string) {
  const bytes = getUtf8ByteLength(payload);

  if (bytes > MAX_CLOUD_BACKUP_BYTES) {
    throw new CloudBackupTooLargeError(bytes);
  }
}

function toCloudBackupEnvelope(
  schemaVersion: number,
  savedAt: string,
  validated: ValidatedAppData,
  fallbackLanguage: Language,
): CloudBackupEnvelope {
  const appData = normalizeAppData(validated.appData, fallbackLanguage);

  return {
    schemaVersion,
    savedAt,
    appData: appData.preferences.lastBackupAt
      ? appData
      : {
          ...appData,
          preferences: {
            ...appData.preferences,
            lastBackupAt: savedAt,
          },
        },
  };
}

function validateLegacyAppData(raw: unknown): ValidatedAppData {
  return validateAppData(anonymizeOrphanedSeatAssignments(raw));
}

function parseSerializedBackup(raw: unknown, fallbackLanguage: Language): CloudBackupEnvelope {
  if (
    !isRecord(raw) ||
    !hasExactKeys(
      raw,
      ["schemaVersion", "savedAt", "appDataVersion", "timerMinutes", "payload"],
      ["schemaVersion", "savedAt", "appDataVersion", "payload"],
    ) ||
    raw.schemaVersion !== CLOUD_BACKUP_SCHEMA_VERSION ||
    !isRealDateString(raw.savedAt) ||
    (raw.appDataVersion !== 1 && raw.appDataVersion !== 2) ||
    ("timerMinutes" in raw && !isIntegerInRange(raw.timerMinutes, 1, 99)) ||
    typeof raw.payload !== "string"
  ) {
    invalid("Cloud backup metadata is invalid.");
  }

  assertCloudBackupPayloadSize(raw.payload);

  let payload: unknown;
  try {
    payload = JSON.parse(raw.payload);
  } catch {
    invalid("Cloud backup payload is not valid JSON.");
  }

  const validated = validateAppData(payload);
  if (
    validated.version !== raw.appDataVersion ||
    ("timerMinutes" in raw && validated.timerMinutes !== raw.timerMinutes)
  ) {
    invalid("Cloud backup metadata does not match its payload.");
  }

  return toCloudBackupEnvelope(CLOUD_BACKUP_SCHEMA_VERSION, raw.savedAt, validated, fallbackLanguage);
}

function parseLegacyBackup(raw: unknown, fallbackLanguage: Language): CloudBackupEnvelope {
  if (
    !isRecord(raw) ||
    !hasExactKeys(raw, ["schemaVersion", "savedAt", "appData"]) ||
    raw.schemaVersion !== 1 ||
    !isRealDateString(raw.savedAt)
  ) {
    invalid("Legacy cloud backup metadata is invalid.");
  }

  return toCloudBackupEnvelope(1, raw.savedAt, validateLegacyAppData(raw.appData), fallbackLanguage);
}

function parseMergeBaseLegacyBackup(raw: unknown, fallbackLanguage: Language): CloudBackupEnvelope {
  if (
    !isRecord(raw) ||
    !hasExactKeys(raw, ["appData", "updatedAt"]) ||
    !isRealDateString(raw.updatedAt)
  ) {
    invalid("Legacy cloud backup metadata is invalid.");
  }

  return toCloudBackupEnvelope(1, raw.updatedAt, validateLegacyAppData(raw.appData), fallbackLanguage);
}

function parseCloudBackup(raw: unknown, fallbackLanguage: Language): CloudBackupEnvelope {
  if (!isRecord(raw)) {
    invalid("Cloud backup metadata is invalid.");
  }

  if (hasExactKeys(raw, ["appData", "updatedAt"])) {
    return parseMergeBaseLegacyBackup(raw, fallbackLanguage);
  }

  if (typeof raw.schemaVersion !== "number") {
    invalid("Cloud backup metadata is invalid.");
  }

  if (raw.schemaVersion === CLOUD_BACKUP_SCHEMA_VERSION) {
    return parseSerializedBackup(raw, fallbackLanguage);
  }

  if (raw.schemaVersion === 1) {
    return parseLegacyBackup(raw, fallbackLanguage);
  }

  invalid("Cloud backup schema version is unsupported.");
}

export async function uploadCloudBackup(uid: string, appData: LocalAppData) {
  const validated = validateAppData(appData);
  const payload = JSON.stringify(validated.appData);

  assertCloudBackupPayloadSize(payload);

  const backup = {
    schemaVersion: CLOUD_BACKUP_SCHEMA_VERSION,
    savedAt: validated.appData.preferences.lastBackupAt ?? getNow(),
    appDataVersion: validated.version,
    ...(validated.timerMinutes === undefined ? {} : { timerMinutes: validated.timerMinutes }),
    payload,
  };

  await setDoc(backupDoc(uid), backup);
}

export async function downloadCloudBackup(uid: string, fallbackLanguage: Language) {
  const snapshot = await getDoc(backupDoc(uid));

  if (!snapshot.exists()) {
    return null;
  }

  return parseCloudBackup(snapshot.data(), fallbackLanguage);
}
