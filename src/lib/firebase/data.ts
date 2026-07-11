import { doc, getDoc, setDoc } from "firebase/firestore";

import { normalizeAppData } from "@/lib/app-data";
import { getFirebaseDb } from "@/lib/firebase/client";
import { CloudBackupEnvelope, Language, LocalAppData } from "@/lib/types";

export const CLOUD_BACKUP_SCHEMA_VERSION = 1;
export const MAX_CLOUD_BACKUP_BYTES = 900 * 1024;

type UnknownRecord = Record<string, unknown>;

export class CloudBackupTooLargeError extends Error {
  constructor(
    readonly bytes: number,
    readonly limit = MAX_CLOUD_BACKUP_BYTES,
  ) {
    super(`Cloud backup exceeds the ${limit}-byte limit.`);
    this.name = "CloudBackupTooLargeError";
  }
}

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isString(value: unknown): value is string {
  return typeof value === "string";
}

function isNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function getTimestampOrFallback(...candidates: Array<string | undefined>) {
  for (const candidate of candidates) {
    if (candidate && candidate.trim()) {
      return candidate;
    }
  }

  return getNow();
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

function extractBackupPayload(raw: unknown) {
  if (!isRecord(raw)) {
    return null;
  }

  if (isRecord(raw.appData)) {
    return raw.appData;
  }

  if ("version" in raw && "classes" in raw) {
    return raw;
  }

  return null;
}

function getUtf8ByteLength(value: string) {
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(value).byteLength;
  }

  return unescape(encodeURIComponent(value)).length;
}

function assertCloudBackupSize(backup: CloudBackupEnvelope) {
  const bytes = getUtf8ByteLength(JSON.stringify(backup));

  if (bytes > MAX_CLOUD_BACKUP_BYTES) {
    throw new CloudBackupTooLargeError(bytes);
  }
}

export function normalizeCloudBackup(
  raw: unknown,
  fallbackLanguage: Language,
): CloudBackupEnvelope | null {
  if (isRecord(raw) && "schemaVersion" in raw) {
    if (!isNumber(raw.schemaVersion) || raw.schemaVersion !== CLOUD_BACKUP_SCHEMA_VERSION) {
      return null;
    }
  }

  const payload = extractBackupPayload(raw);

  if (!payload) {
    return null;
  }

  const appData = normalizeAppData(payload, fallbackLanguage);
  const rawRecord = isRecord(raw) ? raw : {};
  const savedAt = getTimestampOrFallback(
    isString(rawRecord.savedAt) ? rawRecord.savedAt : undefined,
    isString(rawRecord.updatedAt) ? rawRecord.updatedAt : undefined,
    appData.preferences.lastBackupAt,
  );
  const normalizedAppData = appData.preferences.lastBackupAt
    ? appData
    : {
        ...appData,
        preferences: {
          ...appData.preferences,
          lastBackupAt: savedAt,
        },
      };

  return {
    schemaVersion: CLOUD_BACKUP_SCHEMA_VERSION,
    savedAt,
    appData: normalizedAppData,
  };
}

function createCloudBackupEnvelope(appData: LocalAppData): CloudBackupEnvelope {
  const savedAt = appData.preferences.lastBackupAt ?? getNow();

  return {
    schemaVersion: CLOUD_BACKUP_SCHEMA_VERSION,
    savedAt,
    appData: normalizeAppData(appData, appData.preferences.language),
  };
}

export async function uploadCloudBackup(uid: string, appData: LocalAppData) {
  const backup = createCloudBackupEnvelope(appData);

  assertCloudBackupSize(backup);
  await setDoc(backupDoc(uid), backup);
}

export async function downloadCloudBackup(uid: string, fallbackLanguage: Language) {
  const snapshot = await getDoc(backupDoc(uid));

  if (!snapshot.exists()) {
    return null;
  }

  return normalizeCloudBackup(snapshot.data(), fallbackLanguage);
}
