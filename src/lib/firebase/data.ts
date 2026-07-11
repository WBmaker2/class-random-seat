import { doc, getDoc, setDoc } from "firebase/firestore";

import { normalizeAppData } from "@/lib/app-data";
import { getFirebaseDb } from "@/lib/firebase/client";
import { CloudBackupEnvelope, Language, LocalAppData } from "@/lib/types";

export const CLOUD_BACKUP_SCHEMA_VERSION = 2;
export const MAX_CLOUD_BACKUP_BYTES = 900 * 1024;

type UnknownRecord = Record<string, unknown>;
type AppDataVersion = 1 | 2;

type ValidatedAppData = {
  appData: LocalAppData;
  version: AppDataVersion;
  timerMinutes?: number;
};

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

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isIntegerInRange(value: unknown, minimum: number, maximum: number) {
  return typeof value === "number" && Number.isInteger(value) && value >= minimum && value <= maximum;
}

function hasExactKeys(value: UnknownRecord, allowedKeys: string[], requiredKeys = allowedKeys) {
  const keys = Object.keys(value);

  return (
    keys.every((key) => allowedKeys.includes(key)) &&
    requiredKeys.every((key) => key in value)
  );
}

function invalid(message: string): never {
  throw new CloudBackupValidationError(message);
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

function validateLayoutTemplate(value: unknown, field: string) {
  if (
    !isRecord(value) ||
    !hasExactKeys(value, ["rows", "pairsPerRow"]) ||
    !isIntegerInRange(value.rows, 1, 5) ||
    !isIntegerInRange(value.pairsPerRow, 1, 3)
  ) {
    invalid(`${field} must be a supported layout template.`);
  }

  return value as { rows: number; pairsPerRow: number };
}

function validateClassroom(value: unknown, index: number) {
  if (
    !isRecord(value) ||
    !hasExactKeys(
      value,
      ["id", "name", "memo", "layoutTemplate", "lastViewedSeatPlanId", "createdAt", "updatedAt"],
      ["id", "name", "memo", "layoutTemplate", "createdAt", "updatedAt"],
    ) ||
    !isNonEmptyString(value.id) ||
    !isNonEmptyString(value.name) ||
    typeof value.memo !== "string" ||
    !isNonEmptyString(value.createdAt) ||
    !isNonEmptyString(value.updatedAt) ||
    ("lastViewedSeatPlanId" in value && !isNonEmptyString(value.lastViewedSeatPlanId))
  ) {
    invalid(`classes[${index}] is invalid.`);
  }

  validateLayoutTemplate(value.layoutTemplate, `classes[${index}].layoutTemplate`);
  return value;
}

function validateStudent(value: unknown, classId: string, index: number) {
  if (
    !isRecord(value) ||
    !hasExactKeys(value, ["id", "name", "gender", "createdAt", "updatedAt"]) ||
    !isNonEmptyString(value.id) ||
    !isNonEmptyString(value.name) ||
    (value.gender !== "male" && value.gender !== "female") ||
    !isNonEmptyString(value.createdAt) ||
    !isNonEmptyString(value.updatedAt)
  ) {
    invalid(`studentsByClass.${classId}[${index}] is invalid.`);
  }

  return value;
}

function validateSeat(
  value: unknown,
  classId: string,
  planId: string,
  index: number,
  layout: { rows: number; pairsPerRow: number },
  students: Map<string, UnknownRecord>,
) {
  if (
    !isRecord(value) ||
    !hasExactKeys(value, ["seatId", "row", "pair", "side", "studentId", "studentName", "gender"]) ||
    !isNonEmptyString(value.seatId) ||
    !isIntegerInRange(value.row, 1, layout.rows) ||
    !isIntegerInRange(value.pair, 1, layout.pairsPerRow) ||
    (value.side !== "left" && value.side !== "right")
  ) {
    invalid(`seatPlansByClass.${classId}.${planId}.seats[${index}] is invalid.`);
  }

  if (value.seatId !== `r${value.row}-p${value.pair}-${value.side}`) {
    invalid(`seatPlansByClass.${classId}.${planId}.seats[${index}] has an invalid seat id.`);
  }

  if (value.studentId === null) {
    if (value.studentName !== null || value.gender !== null) {
      invalid(`seatPlansByClass.${classId}.${planId}.seats[${index}] has inconsistent empty data.`);
    }

    return value;
  }

  if (
    !isNonEmptyString(value.studentId) ||
    !isNonEmptyString(value.studentName) ||
    (value.gender !== "male" && value.gender !== "female")
  ) {
    invalid(`seatPlansByClass.${classId}.${planId}.seats[${index}] has an invalid student reference.`);
  }

  const student = students.get(value.studentId);

  if (!student) {
    invalid(`seatPlansByClass.${classId}.${planId}.seats[${index}] references a missing student.`);
  }

  return value;
}

function validateSeatPlan(
  value: unknown,
  classId: string,
  index: number,
  students: Map<string, UnknownRecord>,
) {
  if (
    !isRecord(value) ||
    !hasExactKeys(value, ["id", "title", "assignmentMode", "layoutTemplate", "seats", "createdAt", "updatedAt"]) ||
    !isNonEmptyString(value.id) ||
    !isNonEmptyString(value.title) ||
    (value.assignmentMode !== "random" && value.assignmentMode !== "mixed_pairs_preferred") ||
    !Array.isArray(value.seats) ||
    !isNonEmptyString(value.createdAt) ||
    !isNonEmptyString(value.updatedAt)
  ) {
    invalid(`seatPlansByClass.${classId}[${index}] is invalid.`);
  }

  const layout = validateLayoutTemplate(value.layoutTemplate, `seatPlansByClass.${classId}[${index}].layoutTemplate`);
  const expectedSeatIds = new Set<string>();

  for (let row = 1; row <= layout.rows; row += 1) {
    for (let pair = 1; pair <= layout.pairsPerRow; pair += 1) {
      expectedSeatIds.add(`r${row}-p${pair}-left`);
      expectedSeatIds.add(`r${row}-p${pair}-right`);
    }
  }

  if (value.seats.length !== expectedSeatIds.size) {
    invalid(`seatPlansByClass.${classId}[${index}] has an invalid seat count.`);
  }

  const seatIds = new Set<string>();

  value.seats.forEach((seat, seatIndex) => {
    const validSeat = validateSeat(seat, classId, value.id as string, seatIndex, layout, students);

    if (seatIds.has(validSeat.seatId as string)) {
      invalid(`seatPlansByClass.${classId}[${index}] has duplicate seats.`);
    }

    seatIds.add(validSeat.seatId as string);
  });

  if (seatIds.size !== expectedSeatIds.size || [...seatIds].some((seatId) => !expectedSeatIds.has(seatId))) {
    invalid(`seatPlansByClass.${classId}[${index}] has an invalid seat layout.`);
  }

  return value;
}

function validatePreferences(value: unknown, classIds: Set<string>, seatPlanIds: Map<string, Set<string>>) {
  if (
    !isRecord(value) ||
    !hasExactKeys(
      value,
      ["language", "recentClassId", "lastBackupAt", "lastRestoreAt", "timerMinutes"],
      ["language"],
    ) ||
    (value.language !== "ko" && value.language !== "en") ||
    ("recentClassId" in value && (!isNonEmptyString(value.recentClassId) || !classIds.has(value.recentClassId))) ||
    ("lastBackupAt" in value && !isNonEmptyString(value.lastBackupAt)) ||
    ("lastRestoreAt" in value && !isNonEmptyString(value.lastRestoreAt)) ||
    ("timerMinutes" in value && !isIntegerInRange(value.timerMinutes, 1, 99))
  ) {
    invalid("preferences are invalid.");
  }

  return {
    timerMinutes: "timerMinutes" in value ? (value.timerMinutes as number) : undefined,
    recentClassId: "recentClassId" in value ? value.recentClassId : undefined,
    seatPlanIds,
  };
}

function validateAppData(raw: unknown): ValidatedAppData {
  if (
    !isRecord(raw) ||
    !hasExactKeys(raw, ["version", "classes", "studentsByClass", "seatPlansByClass", "preferences"]) ||
    (raw.version !== 1 && raw.version !== 2) ||
    !Array.isArray(raw.classes) ||
    !isRecord(raw.studentsByClass) ||
    !isRecord(raw.seatPlansByClass)
  ) {
    invalid("App data has an invalid root shape.");
  }

  const classIds = new Set<string>();
  const classrooms = raw.classes.map((classroom, index) => {
    const validClassroom = validateClassroom(classroom, index);

    if (classIds.has(validClassroom.id as string)) {
      invalid("App data has duplicate class ids.");
    }

    classIds.add(validClassroom.id as string);
    return validClassroom;
  });
  const studentsByClassRecord = raw.studentsByClass as UnknownRecord;
  const seatPlansByClassRecord = raw.seatPlansByClass as UnknownRecord;
  const hasMatchingClassMapKeys = (value: UnknownRecord) =>
    Object.keys(value).length === classIds.size && Object.keys(value).every((key) => classIds.has(key));

  if (!hasMatchingClassMapKeys(studentsByClassRecord) || !hasMatchingClassMapKeys(seatPlansByClassRecord)) {
    invalid("Class maps must exactly match class ids.");
  }

  const studentsByClass = new Map<string, Map<string, UnknownRecord>>();

  classIds.forEach((classId) => {
    const students = studentsByClassRecord[classId];

    if (!Array.isArray(students)) {
      invalid(`studentsByClass.${classId} must be an array.`);
    }

    const studentsById = new Map<string, UnknownRecord>();
    students.forEach((student, index) => {
      const validStudent = validateStudent(student, classId, index);
      const studentId = validStudent.id as string;

      if (studentsById.has(studentId)) {
        invalid(`studentsByClass.${classId} has duplicate student ids.`);
      }

      studentsById.set(studentId, validStudent);
    });
    studentsByClass.set(classId, studentsById);
  });

  const seatPlanIds = new Map<string, Set<string>>();

  classIds.forEach((classId) => {
    const plans = seatPlansByClassRecord[classId];

    if (!Array.isArray(plans)) {
      invalid(`seatPlansByClass.${classId} must be an array.`);
    }

    const planIds = new Set<string>();
    plans.forEach((plan, index) => {
      const validPlan = validateSeatPlan(plan, classId, index, studentsByClass.get(classId) as Map<string, UnknownRecord>);
      const planId = validPlan.id as string;

      if (planIds.has(planId)) {
        invalid(`seatPlansByClass.${classId} has duplicate seat-plan ids.`);
      }

      planIds.add(planId);
    });
    seatPlanIds.set(classId, planIds);
  });

  const preferences = validatePreferences(raw.preferences, classIds, seatPlanIds);

  classrooms.forEach((classroom) => {
    const classId = classroom.id as string;

    if (
      "lastViewedSeatPlanId" in classroom &&
      !seatPlanIds.get(classId)?.has(classroom.lastViewedSeatPlanId as string)
    ) {
      invalid(`classes.${classId} has an invalid last viewed seat plan.`);
    }
  });

  return {
    appData: raw as unknown as LocalAppData,
    version: raw.version,
    timerMinutes: preferences.timerMinutes,
  };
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

function parseSerializedBackup(raw: unknown, fallbackLanguage: Language): CloudBackupEnvelope {
  if (
    !isRecord(raw) ||
    !hasExactKeys(raw, ["schemaVersion", "savedAt", "appDataVersion", "timerMinutes", "payload"], ["schemaVersion", "savedAt", "appDataVersion", "payload"]) ||
    raw.schemaVersion !== CLOUD_BACKUP_SCHEMA_VERSION ||
    !isNonEmptyString(raw.savedAt) ||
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
    !isNonEmptyString(raw.savedAt)
  ) {
    invalid("Legacy cloud backup metadata is invalid.");
  }

  return toCloudBackupEnvelope(1, raw.savedAt, validateAppData(raw.appData), fallbackLanguage);
}

function parseCloudBackup(raw: unknown, fallbackLanguage: Language): CloudBackupEnvelope {
  if (!isRecord(raw) || typeof raw.schemaVersion !== "number") {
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
