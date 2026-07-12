import { normalizeAppData } from "@/lib/app-data";
import {
  clearRecoveryAppData,
  loadRecoveryAppData,
  readRecoveryAppData,
  RecoverySnapshotReadResult,
  saveRecoveryAppData,
} from "@/lib/local-app-data";
import { CloudBackupEnvelope, Language, LocalAppData, PersistenceResult } from "@/lib/types";

export function buildRestoredAppData(backup: CloudBackupEnvelope): LocalAppData {
  return {
    ...backup.appData,
    preferences: {
      ...backup.appData.preferences,
      lastRestoreAt: new Date().toISOString(),
    },
  };
}

export function withCloudBackupTimestamp(
  current: LocalAppData,
  lastBackupAt: string,
): LocalAppData {
  return {
    ...current,
    preferences: {
      ...current.preferences,
      lastBackupAt,
    },
  };
}

export function removeStudentFromClass(
  current: LocalAppData,
  classId: string,
  studentId: string,
): LocalAppData {
  return {
    ...current,
    studentsByClass: {
      ...current.studentsByClass,
      [classId]: (current.studentsByClass[classId] ?? []).filter((item) => item.id !== studentId),
    },
  };
}

export function removeStudentPermanently(
  current: LocalAppData,
  classId: string,
  studentId: string,
): LocalAppData {
  return {
    ...removeStudentFromClass(current, classId, studentId),
    seatPlansByClass: {
      ...current.seatPlansByClass,
      [classId]: (current.seatPlansByClass[classId] ?? []).map((seatPlan) => ({
        ...seatPlan,
        seats: seatPlan.seats.map((seat) =>
          seat.studentId === studentId
            ? { ...seat, studentId: null, studentName: null, gender: null }
            : seat,
        ),
      })),
    },
  };
}

export function removeClassroom(current: LocalAppData, classId: string): LocalAppData {
  const studentsByClass = Object.fromEntries(
    Object.entries(current.studentsByClass).filter(([id]) => id !== classId),
  );
  const seatPlansByClass = Object.fromEntries(
    Object.entries(current.seatPlansByClass).filter(([id]) => id !== classId),
  );

  return normalizeAppData(
    {
      ...current,
      classes: current.classes.filter((classroom) => classroom.id !== classId),
      studentsByClass,
      seatPlansByClass,
    },
    current.preferences.language,
  );
}

export function removeSeatPlan(
  current: LocalAppData,
  classId: string,
  seatPlanId: string,
): LocalAppData {
  const remainingSeatPlans = (current.seatPlansByClass[classId] ?? []).filter(
    (seatPlan) => seatPlan.id !== seatPlanId,
  );

  return normalizeAppData(
    {
      ...current,
      classes: current.classes.map((classroom) => {
        if (classroom.id !== classId) {
          return classroom;
        }

        const classroomWithoutSelection = { ...classroom };
        delete classroomWithoutSelection.lastViewedSeatPlanId;
        const nextLastViewedSeatPlanId = remainingSeatPlans.some(
          (seatPlan) => seatPlan.id === classroom.lastViewedSeatPlanId,
        )
          ? classroom.lastViewedSeatPlanId
          : remainingSeatPlans[0]?.id;

        return {
          ...classroomWithoutSelection,
          ...(nextLastViewedSeatPlanId ? { lastViewedSeatPlanId: nextLastViewedSeatPlanId } : {}),
        };
      }),
      seatPlansByClass: {
        ...current.seatPlansByClass,
        [classId]: remainingSeatPlans,
      },
    },
    current.preferences.language,
  );
}

export function createRecoverySnapshot(data: LocalAppData): PersistenceResult {
  return saveRecoveryAppData(data);
}

export function restoreRecoverySnapshot(language: Language): LocalAppData | null {
  return loadRecoveryAppData(language);
}

type RecoverySnapshotReader = () => RecoverySnapshotReadResult;
type RecoverySnapshotWriter = (data: LocalAppData) => PersistenceResult;

export function scrubRecoverySnapshotForDestructiveUpdate(
  readRecovery: RecoverySnapshotReader,
  saveRecovery: RecoverySnapshotWriter,
  updater: (current: LocalAppData) => LocalAppData,
): { ok: boolean; recoveryPresent?: boolean } {
  const recovery = readRecovery();

  if (recovery.status === "missing") {
    return { ok: true, recoveryPresent: false };
  }

  if (recovery.status !== "available") {
    return { ok: false };
  }

  const persisted = saveRecovery(updater(recovery.appData));

  return persisted.ok ? { ok: true, recoveryPresent: true } : { ok: false };
}

export function scrubStoredRecoveryForDestructiveUpdate(
  updater: (current: LocalAppData) => LocalAppData,
  language: Language,
) {
  return scrubRecoverySnapshotForDestructiveUpdate(
    () => readRecoveryAppData(language),
    saveRecoveryAppData,
    updater,
  );
}

type OneShotRecoveryResult =
  | { ok: false; persistence: PersistenceResult }
  | { ok: true; appData: LocalAppData; recoveryConsumed: boolean };

export function consumeRecoverySnapshot(): PersistenceResult {
  return clearRecoveryAppData();
}

export function applyOneShotRecovery(
  recovery: LocalAppData,
  persistPrimary: (data: LocalAppData) => PersistenceResult,
  applyToUi: (data: LocalAppData) => void,
  consumeRecovery: () => PersistenceResult = consumeRecoverySnapshot,
): OneShotRecoveryResult {
  const restoredData = buildRestoredAppData({
    schemaVersion: 1,
    savedAt: new Date().toISOString(),
    appData: recovery,
  });
  const persistence = persistPrimary(restoredData);

  if (!persistence.ok) {
    return { ok: false, persistence };
  }

  applyToUi(restoredData);
  const consumeResult = consumeRecovery();

  return {
    ok: true,
    appData: restoredData,
    recoveryConsumed: consumeResult.ok,
  };
}

export function resolveDialogFocusTarget(
  trigger: HTMLElement | null,
  fallback?: HTMLElement | null,
) {
  if (trigger?.isConnected) {
    return trigger;
  }

  if (fallback?.isConnected) {
    return fallback;
  }

  return null;
}
