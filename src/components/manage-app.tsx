"use client";

import Link from "next/link";
import {
  ChangeEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { signInWithPopup, signInWithRedirect, signOut } from "firebase/auth";
import clsx from "clsx";
import { BackupPanel } from "@/components/manage/backup-panel";
import { ClassPanel } from "@/components/manage/class-panel";
import { ClassDialog, ConfirmationDialog } from "@/components/manage/manage-dialogs";
import { ManageSection, ManageSectionNav } from "@/components/manage/manage-section-nav";
import { SeatPlanPanel } from "@/components/manage/seat-plan-panel";
import { StudentPanel } from "@/components/manage/student-panel";
import { UpdateHistory } from "@/components/update-history";
import styles from "@/components/dashboard-app.module.css";
import { LanguageSwitch } from "@/components/shared-app-ui";
import { useLanguage } from "@/components/providers";
import { useCloudAuth } from "@/hooks/use-cloud-auth";
import { usePersistedAppData } from "@/hooks/use-persisted-app-data";
import { CloudOperationToken } from "@/lib/cloud-operation";
import { formatDisplayDate } from "@/lib/date";
import { googleProvider, hasFirebaseConfig } from "@/lib/firebase/client";
import { downloadCloudBackup, uploadCloudBackup } from "@/lib/firebase/data";
import { useI18n } from "@/lib/i18n";
import { createLocalId } from "@/lib/local-app-data";
import {
  applyOneShotRecovery,
  buildRestoredAppData,
  createRecoverySnapshot,
  removeClassroom,
  removeSeatPlan,
  removeStudentPermanently,
  resolveDialogFocusTarget,
  restoreRecoverySnapshot,
  scrubStoredRecoveryForDestructiveUpdate,
  withCloudBackupTimestamp,
} from "@/lib/manage-app-actions";
import { generateSeatAssignments, getSeatCapacity } from "@/lib/layout";
import { PortableBackup, PortableBackupParseError, createPortableBackup, parsePortableBackup } from "@/lib/portable-backup";
import { ImportRowError, parseStudentImport } from "@/lib/student-import";
import {
  ClassDraft,
  ClassroomRecord,
  CloudBackupEnvelope,
  Language,
  LocalAppData,
  SeatAssignment,
  SeatAssignmentMode,
  SeatPlanRecord,
  StudentDraft,
  StudentRecord,
} from "@/lib/types";

const DEFAULT_CLASS_DRAFT: ClassDraft = {
  name: "",
  memo: "",
  layoutTemplate: { rows: 4, pairsPerRow: 3 },
};

const DEFAULT_STUDENT_DRAFT: StudentDraft = { name: "", gender: "male" };

type PendingConfirm =
  | { kind: "cloud-restore"; backup: CloudBackupEnvelope; operation: CloudOperationToken }
  | { kind: "portable-import"; backup: PortableBackup }
  | { kind: "delete-class"; classroom: ClassroomRecord }
  | { kind: "delete-seat-plan"; classroom: ClassroomRecord; seatPlan: SeatPlanRecord }
  | { kind: "delete-student"; classroom: ClassroomRecord; student: StudentRecord };

type UndoSnapshot = {
  assignmentMode: SeatAssignmentMode;
  seatPlanId: string;
  seats: SeatAssignment[];
};

function createUniqueStudentId(existingIds: Set<string>) {
  let id = createLocalId("student");

  while (existingIds.has(id)) {
    id = createLocalId("student");
  }

  existingIds.add(id);
  return id;
}

export function ManageApp() {
  const { language, setLanguage } = useLanguage();
  const { t } = useI18n();
  const {
    appData,
    setAppData,
    ready: localDataReady,
    selectedClassId,
    setSelectedClassId,
    selectedSeatPlanId,
    setSelectedSeatPlanId,
    applyDerivedSelection,
    persistenceError,
    clearPersistenceError,
    flushPersistence,
    commitPersistedUpdate,
  } = usePersistedAppData();
  const [activeSection, setActiveSection] = useState<ManageSection>("classes");
  const [isMobileWorkspace, setIsMobileWorkspace] = useState(false);
  const [classDialogOpen, setClassDialogOpen] = useState(false);
  const [classDialogMode, setClassDialogMode] = useState<"create" | "edit">("create");
  const [classDraft, setClassDraft] = useState<ClassDraft>(DEFAULT_CLASS_DRAFT);
  const [studentDraft, setStudentDraft] = useState<StudentDraft>(DEFAULT_STUDENT_DRAFT);
  const [editingStudentId, setEditingStudentId] = useState<string | null>(null);
  const [studentSearchQuery, setStudentSearchQuery] = useState("");
  const [studentImportText, setStudentImportText] = useState("");
  const [studentImportErrors, setStudentImportErrors] = useState<ImportRowError[]>([]);
  const [studentImportWarning, setStudentImportWarning] = useState("");
  const [seatPlanTitle, setSeatPlanTitle] = useState("");
  const [assignmentMode, setAssignmentMode] = useState<SeatAssignmentMode>("random");
  const [selectedSwapSeatIds, setSelectedSwapSeatIds] = useState<string[]>([]);
  const [selectionAnnouncement, setSelectionAnnouncement] = useState("");
  const [undoSnapshot, setUndoSnapshot] = useState<UndoSnapshot | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);
  const [recoveryAvailable, setRecoveryAvailable] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const {
    auth,
    authLoading,
    authUser,
    beginCloudOperation,
    invalidateCloudOperations,
    isCurrentCloudOperation,
  } = useCloudAuth({
    onConnected: () => setStatusMessage(t("backupConnected")),
    onError: (message) => setErrorMessage(message),
  });
  const lastDialogTriggerRef = useRef<HTMLElement | null>(null);
  const studentNameInputRef = useRef<HTMLInputElement | null>(null);

  const classes = appData.classes;
  const selectedClass = useMemo(
    () => classes.find((item) => item.id === selectedClassId) ?? null,
    [classes, selectedClassId],
  );
  const students = useMemo(
    () => (selectedClassId ? appData.studentsByClass[selectedClassId] ?? [] : []),
    [appData.studentsByClass, selectedClassId],
  );
  const seatPlans = useMemo(
    () => (selectedClassId ? appData.seatPlansByClass[selectedClassId] ?? [] : []),
    [appData.seatPlansByClass, selectedClassId],
  );
  const selectedSeatPlan = useMemo(
    () => seatPlans.find((item) => item.id === selectedSeatPlanId) ?? null,
    [seatPlans, selectedSeatPlanId],
  );
  const selectedSwapSeats = useMemo(
    () =>
      selectedSwapSeatIds
        .map((seatId) => selectedSeatPlan?.seats.find((seat) => seat.seatId === seatId))
        .filter((seat): seat is SeatAssignment => Boolean(seat)),
    [selectedSeatPlan, selectedSwapSeatIds],
  );
  const currentLayout =
    selectedSeatPlan?.layoutTemplate ?? selectedClass?.layoutTemplate ?? DEFAULT_CLASS_DRAFT.layoutTemplate;

  useEffect(() => {
    const mediaQuery = window.matchMedia("(max-width: 799px)");
    const updateMobileWorkspace = () => setIsMobileWorkspace(mediaQuery.matches);

    updateMobileWorkspace();
    mediaQuery.addEventListener("change", updateMobileWorkspace);

    return () => mediaQuery.removeEventListener("change", updateMobileWorkspace);
  }, []);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("section") !== "backup") {
      return undefined;
    }

    const timer = window.setTimeout(() => setActiveSection("backup"), 0);

    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!localDataReady) {
      return;
    }

    // eslint-disable-next-line react-hooks/set-state-in-effect -- Recovery visibility reflects browser storage after hydration.
    setRecoveryAvailable(Boolean(restoreRecoverySnapshot(language)));
  }, [language, localDataReady]);

  useEffect(() => {
    if (selectedSeatPlan) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- The editor mirrors a selected plan's persisted assignment mode.
      setAssignmentMode(selectedSeatPlan.assignmentMode);
    }
  }, [selectedSeatPlan]);

  const clearMessages = () => {
    setStatusMessage("");
    setErrorMessage("");
  };

  const updateAppData = (updater: (current: LocalAppData) => LocalAppData) => {
    setAppData((current) => updater(current));
  };

  const rememberDialogTrigger = () => {
    lastDialogTriggerRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
  };

  const restoreDialogTriggerFocus = (
    fallback?: HTMLElement | null | (() => HTMLElement | null),
  ) => {
    const trigger = lastDialogTriggerRef.current;

    window.setTimeout(() => {
      const resolvedFallback = typeof fallback === "function" ? fallback() : fallback;
      resolveDialogFocusTarget(trigger, resolvedFallback)?.focus();
      lastDialogTriggerRef.current = null;
    }, 0);
  };

  const closeClassDialog = () => {
    setClassDialogOpen(false);
    restoreDialogTriggerFocus();
  };

  const closePendingConfirm = (
    fallback?: HTMLElement | null | (() => HTMLElement | null),
  ) => {
    setPendingConfirm(null);
    restoreDialogTriggerFocus(fallback);
  };

  const commitCriticalUpdate = (updater: (current: LocalAppData) => LocalAppData) => {
    let nextData: LocalAppData | null = null;
    const result = commitPersistedUpdate((current) => {
      nextData = updater(current);
      return nextData;
    });

    if (!result.ok) {
      setErrorMessage(t("persistenceCriticalBlocked"));
      return null;
    }

    return nextData;
  };

  const commitDestructiveUpdate = (updater: (current: LocalAppData) => LocalAppData) => {
    const recovery = scrubStoredRecoveryForDestructiveUpdate(updater, language);

    if (!recovery.ok) {
      setErrorMessage(t("recoveryDeleteBlocked"));
      return null;
    }

    if (recovery.recoveryPresent) {
      setRecoveryAvailable(true);
    }

    return commitCriticalUpdate(updater);
  };

  const getClassFocusFallback = (nextData: LocalAppData) => () => {
    const classId = nextData.preferences.recentClassId ?? nextData.classes[0]?.id;

    return classId
      ? document.querySelector<HTMLElement>(`[data-testid="class-select-${classId}"]`)
      : document.querySelector<HTMLElement>('[data-testid="create-class-button"]');
  };

  const getSeatPlanFocusFallback = (nextData: LocalAppData, classId: string) => () => {
    const classroom = nextData.classes.find((item) => item.id === classId);
    const seatPlanId = classroom?.lastViewedSeatPlanId;

    return seatPlanId
      ? document.querySelector<HTMLElement>(`[data-testid="seat-plan-select-${seatPlanId}"]`)
      : document.querySelector<HTMLElement>('[data-testid="seat-plan-title-input"]');
  };

  const handleLanguageChange = (nextLanguage: Language) => {
    clearMessages();
    setLanguage(nextLanguage);
  };

  const handleRetryPersistence = () => {
    const result = flushPersistence();

    if (result?.ok) {
      clearPersistenceError();
      setStatusMessage(t("persistenceRetrySuccess"));
    }
  };

  const handleOpenBackup = () => {
    setActiveSection("backup");
    window.setTimeout(() => {
      document.querySelector<HTMLElement>('[data-testid="manage-section-backup"]')?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }, 0);
  };

  const handleSignIn = async () => {
    if (!auth) {
      return;
    }

    clearMessages();

    try {
      await signInWithPopup(auth, googleProvider);
      setStatusMessage(t("backupConnected"));
    } catch (error) {
      const code = typeof error === "object" && error && "code" in error ? String(error.code) : "";

      if (
        code === "auth/unauthorized-domain" ||
        code === "auth/popup-blocked" ||
        code === "auth/popup-closed-by-user" ||
        code === "auth/network-request-failed"
      ) {
        await signInWithRedirect(auth, googleProvider);
        return;
      }

      setErrorMessage(error instanceof Error ? error.message : "Sign-in failed.");
    }
  };

  const handleSignOut = async () => {
    invalidateCloudOperations();
    if (auth) {
      await signOut(auth);
    }
  };

  const handleBackupToCloud = async () => {
    if (!authUser) {
      setErrorMessage(t("backupReady"));
      return;
    }

    clearMessages();
    const operation = beginCloudOperation(authUser.uid);

    try {
      const now = new Date().toISOString();
      const backupSnapshot = withCloudBackupTimestamp(appData, now);

      await uploadCloudBackup(authUser.uid, backupSnapshot);
      if (!isCurrentCloudOperation(operation)) {
        return;
      }
      const nextData = commitCriticalUpdate((current) => withCloudBackupTimestamp(current, now));

      if (!nextData || !isCurrentCloudOperation(operation)) {
        return;
      }

      setStatusMessage(t("backupSaved"));
    } catch (error) {
      if (isCurrentCloudOperation(operation)) {
        setErrorMessage(error instanceof Error ? error.message : "Backup failed.");
      }
    }
  };

  const handleRestoreFromCloud = async () => {
    if (!authUser) {
      setErrorMessage(t("backupReady"));
      return;
    }

    clearMessages();
    const operation = beginCloudOperation(authUser.uid);

    try {
      const backup = await downloadCloudBackup(authUser.uid, language);

      if (!isCurrentCloudOperation(operation)) {
        return;
      }

      if (!backup?.appData) {
        setErrorMessage(t("noCloudBackup"));
        return;
      }

      rememberDialogTrigger();
      setPendingConfirm({ kind: "cloud-restore", backup, operation });
    } catch (error) {
      if (isCurrentCloudOperation(operation)) {
        setErrorMessage(error instanceof Error ? error.message : "Restore failed.");
      }
    }
  };

  const openCreateClassDialog = () => {
    clearMessages();
    rememberDialogTrigger();
    setClassDialogMode("create");
    setClassDraft(DEFAULT_CLASS_DRAFT);
    setClassDialogOpen(true);
  };

  const openEditClassDialog = () => {
    if (!selectedClass) {
      return;
    }

    clearMessages();
    rememberDialogTrigger();
    setClassDialogMode("edit");
    setClassDraft({
      name: selectedClass.name,
      memo: selectedClass.memo,
      layoutTemplate: selectedClass.layoutTemplate,
    });
    setClassDialogOpen(true);
  };

  const handleSaveClass = () => {
    clearMessages();

    if (!classDraft.name.trim()) {
      setErrorMessage(t("className"));
      return;
    }

    const now = new Date().toISOString();

    if (classDialogMode === "create") {
      const classId = createLocalId("class");
      const nextClass: ClassroomRecord = {
        id: classId,
        name: classDraft.name.trim(),
        memo: classDraft.memo.trim(),
        layoutTemplate: classDraft.layoutTemplate,
        createdAt: now,
        updatedAt: now,
      };

      updateAppData((current) => ({
        ...current,
        classes: [nextClass, ...current.classes],
        studentsByClass: { ...current.studentsByClass, [classId]: [] },
        seatPlansByClass: { ...current.seatPlansByClass, [classId]: [] },
        preferences: { ...current.preferences, recentClassId: classId },
      }));
      setSelectedClassId(classId);
      setSelectedSeatPlanId("");
    } else if (selectedClass) {
      updateAppData((current) => ({
        ...current,
        classes: current.classes.map((item) =>
          item.id === selectedClass.id
            ? {
                ...item,
                name: classDraft.name.trim(),
                memo: classDraft.memo.trim(),
                layoutTemplate: classDraft.layoutTemplate,
                updatedAt: now,
              }
            : item,
        ),
      }));
    }

    closeClassDialog();
    setStatusMessage(t("saveSuccessful"));
  };

  const handleSelectClass = (classId: string) => {
    clearMessages();
    const nextClass = classes.find((item) => item.id === classId);
    const nextSeatPlans = appData.seatPlansByClass[classId] ?? [];
    const nextSeatPlanId = nextClass?.lastViewedSeatPlanId ?? nextSeatPlans[0]?.id ?? "";

    setSelectedClassId(classId);
    setSelectedSeatPlanId(nextSeatPlanId);
    setAssignmentMode(nextSeatPlans.find((plan) => plan.id === nextSeatPlanId)?.assignmentMode ?? "random");
    setSelectedSwapSeatIds([]);
    setSelectionAnnouncement("");
    setUndoSnapshot(null);
    updateAppData((current) => ({
      ...current,
      preferences: { ...current.preferences, recentClassId: classId },
    }));
  };

  const handleSelectSeatPlan = (seatPlanId: string) => {
    if (!selectedClass) {
      return;
    }

    const nextSeatPlan = seatPlans.find((seatPlan) => seatPlan.id === seatPlanId);
    setSelectedSeatPlanId(seatPlanId);
    setAssignmentMode(nextSeatPlan?.assignmentMode ?? "random");
    setSelectedSwapSeatIds([]);
    setSelectionAnnouncement("");
    setUndoSnapshot(null);
    updateAppData((current) => ({
      ...current,
      classes: current.classes.map((item) =>
        item.id === selectedClass.id
          ? { ...item, lastViewedSeatPlanId: seatPlanId, updatedAt: new Date().toISOString() }
          : item,
      ),
    }));
  };

  const updateSelectedSeatPlan = (
    updater: (seatPlan: SeatPlanRecord) => SeatPlanRecord,
    successMessage: string,
    invalidateUndo = true,
  ) => {
    if (!selectedClass || !selectedSeatPlan) {
      return;
    }

    const now = new Date().toISOString();
    updateAppData((current) => ({
      ...current,
      seatPlansByClass: {
        ...current.seatPlansByClass,
        [selectedClass.id]: (current.seatPlansByClass[selectedClass.id] ?? []).map((seatPlan) =>
          seatPlan.id === selectedSeatPlan.id ? updater({ ...seatPlan, updatedAt: now }) : seatPlan,
        ),
      },
      classes: current.classes.map((item) =>
        item.id === selectedClass.id
          ? { ...item, lastViewedSeatPlanId: selectedSeatPlan.id, updatedAt: now }
          : item,
      ),
    }));

    if (invalidateUndo) {
      setUndoSnapshot(null);
    }
    setStatusMessage(successMessage);
  };

  const handleStudentSubmit = () => {
    if (!selectedClass) {
      return;
    }

    clearMessages();

    if (!studentDraft.name.trim()) {
      setErrorMessage(t("studentName"));
      return;
    }

    const now = new Date().toISOString();
    setUndoSnapshot(null);
    updateAppData((current) => {
      const currentStudents = current.studentsByClass[selectedClass.id] ?? [];
      const nextStudents = editingStudentId
        ? currentStudents.map((student) =>
            student.id === editingStudentId
              ? { ...student, name: studentDraft.name.trim(), gender: studentDraft.gender, updatedAt: now }
              : student,
          )
        : [
            ...currentStudents,
            {
              id: createUniqueStudentId(new Set(currentStudents.map((student) => student.id))),
              name: studentDraft.name.trim(),
              gender: studentDraft.gender,
              createdAt: now,
              updatedAt: now,
            },
          ];

      return {
        ...current,
        studentsByClass: { ...current.studentsByClass, [selectedClass.id]: nextStudents },
      };
    });

    setStudentDraft(DEFAULT_STUDENT_DRAFT);
    setEditingStudentId(null);
    setStatusMessage(t("saveSuccessful"));
  };

  const handleBulkStudentImport = () => {
    if (!selectedClass) {
      return;
    }

    const parsed = parseStudentImport(studentImportText);
    setStudentImportErrors(parsed.errors);
    setStudentImportWarning("");
    clearMessages();

    if (parsed.valid.length === 0) {
      setErrorMessage(t("importNoValidStudents"));
      return;
    }

    const importedNames = parsed.valid.map((student) => student.name);
    const duplicateNames = importedNames.filter(
      (name, index) =>
        importedNames.indexOf(name) !== index || students.some((student) => student.name === name),
    );
    const now = new Date().toISOString();
    setUndoSnapshot(null);

    updateAppData((current) => {
      const currentStudents = current.studentsByClass[selectedClass.id] ?? [];
      const ids = new Set(currentStudents.map((student) => student.id));
      const importedStudents = parsed.valid.map((student) => ({
        id: createUniqueStudentId(ids),
        name: student.name,
        gender: student.gender,
        createdAt: now,
        updatedAt: now,
      }));

      return {
        ...current,
        studentsByClass: {
          ...current.studentsByClass,
          [selectedClass.id]: [...currentStudents, ...importedStudents],
        },
      };
    });

    setStudentImportText("");
    setStatusMessage(`${parsed.valid.length}${t("importSuccessCount")}`);
    if (duplicateNames.length > 0) {
      setStudentImportWarning(`${t("duplicateNameWarning")}: ${[...new Set(duplicateNames)].join(", ")}`);
    }
  };

  const handleEditStudent = (student: StudentRecord) => {
    clearMessages();
    setEditingStudentId(student.id);
    setStudentDraft({ name: student.name, gender: student.gender });
  };

  const handleDeleteStudent = (student: StudentRecord) => {
    if (!selectedClass) {
      return;
    }

    clearMessages();
    setUndoSnapshot(null);
    rememberDialogTrigger();
    setPendingConfirm({ kind: "delete-student", classroom: selectedClass, student });
  };

  const handleCreateSeatPlan = () => {
    if (!selectedClass) {
      return;
    }

    clearMessages();
    if (!seatPlanTitle.trim()) {
      setErrorMessage(t("seatPlanTitle"));
      return;
    }
    if (students.length > getSeatCapacity(selectedClass.layoutTemplate)) {
      setErrorMessage(t("seatCapacityError"));
      return;
    }

    const now = new Date().toISOString();
    const seatPlanId = createLocalId("seatplan");
    const nextSeatPlan: SeatPlanRecord = {
      id: seatPlanId,
      title: seatPlanTitle.trim(),
      assignmentMode,
      layoutTemplate: selectedClass.layoutTemplate,
      seats: generateSeatAssignments(students, selectedClass.layoutTemplate, assignmentMode),
      createdAt: now,
      updatedAt: now,
    };

    updateAppData((current) => ({
      ...current,
      seatPlansByClass: {
        ...current.seatPlansByClass,
        [selectedClass.id]: [nextSeatPlan, ...(current.seatPlansByClass[selectedClass.id] ?? [])],
      },
      classes: current.classes.map((item) =>
        item.id === selectedClass.id
          ? { ...item, lastViewedSeatPlanId: seatPlanId, updatedAt: now }
          : item,
      ),
    }));
    setSelectedSeatPlanId(seatPlanId);
    setSeatPlanTitle("");
    setSelectedSwapSeatIds([]);
    setSelectionAnnouncement("");
    setUndoSnapshot(null);
    setStatusMessage(t("saveSuccessful"));
  };

  const handleRerandomizeSeatPlan = () => {
    if (!selectedClass || !selectedSeatPlan) {
      return;
    }

    clearMessages();
    if (students.length > getSeatCapacity(selectedSeatPlan.layoutTemplate)) {
      setErrorMessage(t("seatCapacityError"));
      return;
    }

    setUndoSnapshot({
      seatPlanId: selectedSeatPlan.id,
      seats: selectedSeatPlan.seats,
      assignmentMode: selectedSeatPlan.assignmentMode,
    });
    updateSelectedSeatPlan(
      (seatPlan) => ({
        ...seatPlan,
        assignmentMode,
        seats: generateSeatAssignments(students, seatPlan.layoutTemplate, assignmentMode),
      }),
      t("seatPlanUpdated"),
      false,
    );
    setSelectedSwapSeatIds([]);
    setSelectionAnnouncement("");
  };

  const handleUndoRerandomize = () => {
    if (!undoSnapshot || undoSnapshot.seatPlanId !== selectedSeatPlan?.id) {
      return;
    }

    updateSelectedSeatPlan(
      (seatPlan) => ({
        ...seatPlan,
        assignmentMode: undoSnapshot.assignmentMode,
        seats: undoSnapshot.seats,
      }),
      t("undoCompleted"),
      false,
    );
    setAssignmentMode(undoSnapshot.assignmentMode);
    setUndoSnapshot(null);
  };

  const handleToggleSeatSelection = (seatId: string) => {
    if (!selectedSeatPlan) {
      return;
    }

    const seat = selectedSeatPlan.seats.find((item) => item.seatId === seatId);
    if (!seat) {
      return;
    }

    setSelectedSwapSeatIds((current) => {
      const next = current.includes(seatId)
        ? current.filter((item) => item !== seatId)
        : current.length === 2
          ? [seatId]
          : [...current, seatId];
      const seatLabel = `${seat.row}-${seat.pair} ${seat.side === "left" ? "L" : "R"}`;
      setSelectionAnnouncement(
        language === "ko"
          ? `${seatLabel} 좌석을 ${current.includes(seatId) ? "해제" : "선택"}했습니다. 현재 ${next.length}개 선택됨.`
          : `${current.includes(seatId) ? "Deselected" : "Selected"} seat ${seatLabel}. ${next.length} selected.`,
      );
      return next;
    });
  };

  const handleSwapSelectedSeats = () => {
    if (!selectedSeatPlan || selectedSwapSeatIds.length !== 2) {
      setErrorMessage(t("swapSelectionError"));
      return;
    }

    const [firstSeatId, secondSeatId] = selectedSwapSeatIds;
    const firstSeat = selectedSeatPlan.seats.find((seat) => seat.seatId === firstSeatId);
    const secondSeat = selectedSeatPlan.seats.find((seat) => seat.seatId === secondSeatId);
    if (!firstSeat || !secondSeat) {
      setErrorMessage(t("swapSelectionError"));
      return;
    }

    updateSelectedSeatPlan(
      (seatPlan) => ({
        ...seatPlan,
        seats: seatPlan.seats.map((seat) => {
          if (seat.seatId === firstSeatId) {
            return { ...seat, studentId: secondSeat.studentId, studentName: secondSeat.studentName, gender: secondSeat.gender };
          }
          if (seat.seatId === secondSeatId) {
            return { ...seat, studentId: firstSeat.studentId, studentName: firstSeat.studentName, gender: firstSeat.gender };
          }
          return seat;
        }),
      }),
      t("swapCompleted"),
    );
    setSelectedSwapSeatIds([]);
    setSelectionAnnouncement(language === "ko" ? "선택한 두 좌석을 바꿨습니다." : "Swapped the two selected seats.");
  };

  const handleDeleteClass = (classroom: ClassroomRecord) => {
    clearMessages();
    setUndoSnapshot(null);
    rememberDialogTrigger();
    setPendingConfirm({ kind: "delete-class", classroom });
  };

  const handleDeleteSeatPlan = (seatPlan: SeatPlanRecord) => {
    if (!selectedClass) {
      return;
    }

    clearMessages();
    setUndoSnapshot(null);
    rememberDialogTrigger();
    setPendingConfirm({ kind: "delete-seat-plan", classroom: selectedClass, seatPlan });
  };

  const applyIncomingBackup = (backup: CloudBackupEnvelope | PortableBackup, successMessage: string) => {
    const snapshot = createRecoverySnapshot(appData);
    if (!snapshot.ok) {
      setErrorMessage(t("recoverySnapshotFailed"));
      return false;
    }

    const restoredData = buildRestoredAppData(backup);
    const nextData = commitCriticalUpdate(() => restoredData);
    if (!nextData) {
      return false;
    }

    applyDerivedSelection(nextData);
    if (restoredData.preferences.language !== language) {
      setLanguage(restoredData.preferences.language);
    }
    setRecoveryAvailable(true);
    setUndoSnapshot(null);
    setSelectedSwapSeatIds([]);
    setSelectionAnnouncement("");
    setStatusMessage(successMessage);
    return true;
  };

  const handleExport = () => {
    const serialized = JSON.stringify(createPortableBackup(appData), null, 2);
    const blob = new Blob([serialized], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const dateParts = new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Seoul",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
      .formatToParts(new Date())
      .reduce<Record<string, string>>((parts, part) => ({ ...parts, [part.type]: part.value }), {});
    const date = `${dateParts.year}-${dateParts.month}-${dateParts.day}`;

    link.href = url;
    link.download = `class-random-seat-backup-${date}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) {
      return;
    }

    clearMessages();
    try {
      const backup = parsePortableBackup(await file.text(), language);
      rememberDialogTrigger();
      setPendingConfirm({ kind: "portable-import", backup });
    } catch (error) {
      if (error instanceof PortableBackupParseError) {
        setErrorMessage(`${t("importJson")}: ${error.code}`);
      } else {
        setErrorMessage(error instanceof Error ? error.message : "Import failed.");
      }
    }
  };

  const handleRecoverPrevious = () => {
    clearMessages();
    const recovery = restoreRecoverySnapshot(language);
    if (!recovery) {
      setRecoveryAvailable(false);
      return;
    }

    const result = applyOneShotRecovery(
      recovery,
      (restored) => commitPersistedUpdate(() => restored),
      (restored) => {
        applyDerivedSelection(restored);
        if (restored.preferences.language !== language) {
          setLanguage(restored.preferences.language);
        }
        setUndoSnapshot(null);
        setSelectedSwapSeatIds([]);
        setSelectionAnnouncement("");
        setStatusMessage(t("recoveryRestored"));
      },
    );
    if (!result.ok) {
      setErrorMessage(t("persistenceCriticalBlocked"));
      return;
    }

    // A failed clear leaves the existing snapshot available rather than risking data loss.
    setRecoveryAvailable(!result.recoveryConsumed);
  };

  const confirmPendingAction = () => {
    if (!pendingConfirm) {
      return;
    }

    if (pendingConfirm.kind === "cloud-restore") {
      if (!isCurrentCloudOperation(pendingConfirm.operation)) {
        setErrorMessage(t("backupReady"));
        closePendingConfirm();
        return;
      }
      if (applyIncomingBackup(pendingConfirm.backup, t("restoreSaved"))) {
        closePendingConfirm();
      }
      return;
    }
    if (pendingConfirm.kind === "portable-import") {
      if (applyIncomingBackup(pendingConfirm.backup, t("importSuccess"))) {
        closePendingConfirm();
      }
      return;
    }
    if (pendingConfirm.kind === "delete-class") {
      const nextData = commitDestructiveUpdate((current) =>
        removeClassroom(current, pendingConfirm.classroom.id),
      );
      if (!nextData) {
        return;
      }

      applyDerivedSelection(nextData);
      setUndoSnapshot(null);
      setSelectedSwapSeatIds([]);
      setSelectionAnnouncement("");
      closePendingConfirm(getClassFocusFallback(nextData));
      return;
    }
    if (pendingConfirm.kind === "delete-seat-plan") {
      const nextData = commitDestructiveUpdate((current) =>
        removeSeatPlan(current, pendingConfirm.classroom.id, pendingConfirm.seatPlan.id),
      );
      if (!nextData) {
        return;
      }

      applyDerivedSelection(nextData);
      setUndoSnapshot(null);
      setSelectedSwapSeatIds([]);
      setSelectionAnnouncement("");
      closePendingConfirm(getSeatPlanFocusFallback(nextData, pendingConfirm.classroom.id));
      return;
    }

    const nextData = commitDestructiveUpdate((current) =>
      removeStudentPermanently(current, pendingConfirm.classroom.id, pendingConfirm.student.id),
    );
    if (!nextData) {
      return;
    }

    setUndoSnapshot(null);
    if (editingStudentId === pendingConfirm.student.id) {
      setStudentDraft(DEFAULT_STUDENT_DRAFT);
      setEditingStudentId(null);
    }
    closePendingConfirm(studentNameInputRef.current);
  };

  const confirmation = pendingConfirm
    ? (() => {
        if (pendingConfirm.kind === "cloud-restore") {
          return {
            title: t("restoreFromCloud"),
            description: t("restoreConfirm"),
            confirmLabel: t("restoreFromCloud"),
            details: (
              <>
                <span className={styles.pill}>
                  {t("lastBackupAt")} {formatDisplayDate(pendingConfirm.backup.savedAt, language)}
                </span>
                <div className={styles.emptyState}>
                  {pendingConfirm.backup.appData.classes.length} {t("classPanel")}
                </div>
              </>
            ),
          };
        }
        if (pendingConfirm.kind === "portable-import") {
          const imported = pendingConfirm.backup.appData;
          const importedStudents = Object.values(imported.studentsByClass).flat().length;
          const importedPlans = Object.values(imported.seatPlansByClass).flat().length;
          return {
            title: t("importPreview"),
            description: t("importPreviewBody"),
            confirmLabel: t("applyImport"),
            details: (
              <div className={styles.updateHistoryMeta}>
                <span className={styles.pill}>{imported.classes.length} {t("classPanel")}</span>
                <span className={styles.pill}>{importedStudents} {t("students")}</span>
                <span className={styles.pill}>{importedPlans} {t("seatPlans")}</span>
              </div>
            ),
          };
        }
        if (pendingConfirm.kind === "delete-class") {
          return {
            title: t("deleteClass"),
            description: `${pendingConfirm.classroom.name}: ${t("deleteClassConfirm")}`,
            confirmLabel: t("delete"),
            details: null,
          };
        }
        if (pendingConfirm.kind === "delete-seat-plan") {
          return {
            title: t("deleteSeatPlan"),
            description: `${pendingConfirm.seatPlan.title}: ${t("deleteSeatPlanConfirm")}`,
            confirmLabel: t("delete"),
            details: null,
          };
        }
        return {
          title: t("delete"),
          description: `${pendingConfirm.classroom.name} ${pendingConfirm.student.name}: ${t("deleteStudentConfirm")}`,
          confirmLabel: t("delete"),
          details: <div className={styles.emptyState}>{pendingConfirm.student.gender === "male" ? t("male") : t("female")}</div>,
        };
      })()
    : null;

  const isSectionVisible = (section: ManageSection) => !isMobileWorkspace || activeSection === section;

  if (!localDataReady) {
    return null;
  }

  return (
    <main className={styles.shell}>
      <div className={styles.frame}>
        <section className={styles.hero}>
          <div className={styles.heroCopy}>
            <span className={styles.eyebrow}>{t("teacherTools")}</span>
            <h1 className={styles.title}>{t("managePageTitle")}</h1>
            <p className={styles.subtitle}>{t("managePageBody")}</p>
            <div className={styles.heroMetaRow}>
              <p className={styles.heroCompactNote}>{t("manageIntroCompact")}</p>
              <span className={styles.pill}>{t("optionalBackup")}</span>
            </div>
          </div>
          <div className={styles.heroActions}>
            <UpdateHistory language={language} />
            <LanguageSwitch
              labels={{ language: t("language"), korean: t("korean"), english: t("english") }}
              language={language}
              onChange={handleLanguageChange}
            />
            <Link className={styles.ghostButton} href="/">
              {t("backHome")}
            </Link>
            {hasFirebaseConfig ? (
              authUser ? (
                <button className={styles.button} onClick={() => void handleSignOut()} type="button">
                  {t("signOut")}
                </button>
              ) : (
                <button className={styles.button} disabled={authLoading} onClick={() => void handleSignIn()} type="button">
                  {t("signIn")}
                </button>
              )
            ) : null}
          </div>
        </section>

        <div aria-atomic="true" aria-live="polite" className={styles.statusStack}>
          {statusMessage ? <div className={clsx(styles.status, styles.statusSuccess)} role="status">{statusMessage}</div> : null}
          {errorMessage ? <div className={clsx(styles.status, styles.statusError)} role="alert">{errorMessage}</div> : null}
        </div>

        {persistenceError ? (
          <section className={clsx(styles.status, styles.statusError, styles.persistenceWarning)} data-testid="persistence-warning" role="alert">
            <p className={styles.muted}>
              {persistenceError === "quota-exceeded"
                ? t("persistenceQuotaWarning")
                : t("persistenceUnavailableWarning")}
            </p>
            <div className={styles.inlineActions}>
              <button className={styles.ghostButton} onClick={handleRetryPersistence} type="button">
                {t("persistenceRetry")}
              </button>
              <button className={styles.ghostButton} onClick={handleOpenBackup} type="button">
                {t("openBackup")}
              </button>
            </div>
          </section>
        ) : null}

        <ManageSectionNav activeSection={activeSection} onChange={setActiveSection} t={t} />

        <div className={styles.layout}>
          <aside className={styles.sidebar}>
            {isSectionVisible("classes") ? (
              <ClassPanel
                classes={classes}
                onCreateClass={openCreateClassDialog}
                onDeleteClass={handleDeleteClass}
                onSelectClass={handleSelectClass}
                selectedClassId={selectedClassId}
                t={t}
              />
            ) : null}
            {isSectionVisible("students") ? (
              <StudentPanel
                editingStudentId={editingStudentId}
                importErrors={studentImportErrors}
                importText={studentImportText}
                importWarning={studentImportWarning}
                onDeleteStudent={handleDeleteStudent}
                onEditStudent={handleEditStudent}
                onImport={handleBulkStudentImport}
                onImportTextChange={setStudentImportText}
                onSearchChange={setStudentSearchQuery}
                onStopEditing={() => {
                  setEditingStudentId(null);
                  setStudentDraft(DEFAULT_STUDENT_DRAFT);
                }}
                onStudentDraftChange={setStudentDraft}
                onStudentSubmit={handleStudentSubmit}
                searchQuery={studentSearchQuery}
                selectedClass={selectedClass}
                studentDraft={studentDraft}
                studentNameInputRef={studentNameInputRef}
                students={students}
                t={t}
              />
            ) : null}
          </aside>
          <section className={styles.main}>
            {isSectionVisible("seatPlans") ? (
              <SeatPlanPanel
                assignmentMode={assignmentMode}
                canUndo={Boolean(undoSnapshot && undoSnapshot.seatPlanId === selectedSeatPlan?.id)}
                currentLayout={currentLayout}
                language={language}
                onAssignmentModeChange={setAssignmentMode}
                onClearSelection={() => {
                  setSelectedSwapSeatIds([]);
                  setSelectionAnnouncement(language === "ko" ? "좌석 선택을 초기화했습니다." : "Cleared seat selection.");
                }}
                onCreateSeatPlan={handleCreateSeatPlan}
                onDeleteSeatPlan={handleDeleteSeatPlan}
                onEditClass={openEditClassDialog}
                onRerandomize={handleRerandomizeSeatPlan}
                onSelectSeatPlan={handleSelectSeatPlan}
                onSwapSelectedSeats={handleSwapSelectedSeats}
                onToggleSeatSelection={handleToggleSeatSelection}
                onUndo={handleUndoRerandomize}
                seatPlanTitle={seatPlanTitle}
                seatPlans={seatPlans}
                selectedClass={selectedClass}
                selectedSeatPlan={selectedSeatPlan}
                selectedSeatPlanId={selectedSeatPlanId}
                selectedSwapSeatIds={selectedSwapSeatIds}
                selectedSwapSeats={selectedSwapSeats}
                selectionAnnouncement={selectionAnnouncement}
                setSeatPlanTitle={setSeatPlanTitle}
                students={students}
                t={t}
              />
            ) : null}
          </section>
        </div>

        {isSectionVisible("backup") ? (
          <BackupPanel
            authLoading={authLoading}
            classCount={classes.length}
            formatDate={(value) => formatDisplayDate(value, language)}
            hasFirebaseConfig={hasFirebaseConfig}
            lastBackupAt={appData.preferences.lastBackupAt}
            lastRestoreAt={appData.preferences.lastRestoreAt}
            onBackupToCloud={() => void handleBackupToCloud()}
            onExport={handleExport}
            onImportFile={(event) => void handleImportFile(event)}
            onRecoverPrevious={handleRecoverPrevious}
            onRestoreFromCloud={() => void handleRestoreFromCloud()}
            onSignIn={() => void handleSignIn()}
            recoveryAvailable={recoveryAvailable}
            signedIn={Boolean(authUser)}
            t={t}
          />
        ) : null}
      </div>

      {classDialogOpen ? (
        <ClassDialog
          draft={classDraft}
          mode={classDialogMode}
          onClose={closeClassDialog}
          onDraftChange={setClassDraft}
          onSave={handleSaveClass}
          t={t}
        />
      ) : null}
      {confirmation ? (
        <ConfirmationDialog
          confirmLabel={confirmation.confirmLabel}
          description={confirmation.description}
          onClose={() => closePendingConfirm()}
          onConfirm={confirmPendingAction}
          t={t}
          title={confirmation.title}
        >
          {confirmation.details}
        </ConfirmationDialog>
      ) : null}
    </main>
  );
}
