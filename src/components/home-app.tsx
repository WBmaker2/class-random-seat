"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import clsx from "clsx";
import styles from "@/components/dashboard-app.module.css";
import { RandomPickerSection } from "@/components/home/random-picker-section";
import { SeatPlanSection } from "@/components/home/seat-plan-section";
import { TimerSection } from "@/components/home/timer-section";
import { UpdateHistory } from "@/components/update-history";
import { LanguageSwitch } from "@/components/shared-app-ui";
import { useLanguage } from "@/components/providers";
import { useClassroomTimer } from "@/hooks/use-classroom-timer";
import { usePersistedAppData } from "@/hooks/use-persisted-app-data";
import { useI18n } from "@/lib/i18n";
import { drawRandomStudents } from "@/lib/layout";
import { Language, PickerDrawCount, PickerGenderFilter, StudentRecord } from "@/lib/types";
import { APP_VERSION } from "@/lib/version";

function getAudioContext() {
  if (typeof window === "undefined") {
    return null;
  }

  const AudioContextClass =
    window.AudioContext ??
    (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

  if (!AudioContextClass) {
    return null;
  }

  return new AudioContextClass();
}

export function HomeApp() {
  const { language, setLanguage } = useLanguage();
  const { t } = useI18n();
  const audioContextRef = useRef<AudioContext | null>(null);
  const pickerCelebrationTimeoutRef = useRef<number | null>(null);
  const {
    appData,
    setAppData,
    ready: localDataReady,
    selectedClassId,
    setSelectedClassId,
    selectedSeatPlanId,
    setSelectedSeatPlanId,
    persistenceError,
    clearPersistenceError,
    flushPersistence,
  } = usePersistedAppData();
  const [pickerGender, setPickerGender] = useState<PickerGenderFilter>("all");
  const [pickerCount, setPickerCount] = useState<PickerDrawCount>(1);
  const [pickerResult, setPickerResult] = useState<StudentRecord[]>([]);
  const [pickerRemainingIdsByScope, setPickerRemainingIdsByScope] = useState<
    Record<string, string[]>
  >({});
  const [pickerLastDrawIdsByScope, setPickerLastDrawIdsByScope] = useState<
    Record<string, string[]>
  >({});
  const [pickerCycleCompletedByScope, setPickerCycleCompletedByScope] = useState<
    Record<string, boolean>
  >({});
  const [pickerCelebrationOpen, setPickerCelebrationOpen] = useState(false);
  const [pickerAnimationKey, setPickerAnimationKey] = useState(0);
  const [pickerIsDrawing, setPickerIsDrawing] = useState(false);
  const pickerDrawingRef = useRef(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  const classes = appData.classes;
  const selectedClass = useMemo(
    () => classes.find((item) => item.id === selectedClassId) ?? null,
    [classes, selectedClassId],
  );
  const students = useMemo(
    () => (selectedClassId ? appData.studentsByClass[selectedClassId] ?? [] : []),
    [appData.studentsByClass, selectedClassId],
  );
  const pickerCandidates = useMemo(
    () =>
      pickerGender === "all"
        ? students
        : students.filter((student) => student.gender === pickerGender),
    [pickerGender, students],
  );
  const seatPlans = useMemo(
    () => (selectedClassId ? appData.seatPlansByClass[selectedClassId] ?? [] : []),
    [appData.seatPlansByClass, selectedClassId],
  );
  const selectedSeatPlan = useMemo(
    () => seatPlans.find((item) => item.id === selectedSeatPlanId) ?? null,
    [seatPlans, selectedSeatPlanId],
  );
  const currentLayout =
    selectedSeatPlan?.layoutTemplate ??
    selectedClass?.layoutTemplate ?? {
      rows: 4,
      pairsPerRow: 3,
    };
  const pickerScopeKey = `${selectedClassId || "none"}:${pickerGender}`;
  const pickerCandidateMap = useMemo(
    () => new Map(pickerCandidates.map((student) => [student.id, student])),
    [pickerCandidates],
  );
  const pickerRemainingIds = useMemo(
    () => (pickerRemainingIdsByScope[pickerScopeKey] ?? []).filter((id) => pickerCandidateMap.has(id)),
    [pickerCandidateMap, pickerRemainingIdsByScope, pickerScopeKey],
  );
  const pickerCycleCompleted =
    pickerCandidates.length > 0 && (pickerCycleCompletedByScope[pickerScopeKey] ?? false);
  const pickerDrawnCount =
    pickerCandidates.length === 0
      ? 0
      : pickerCycleCompleted
        ? pickerCandidates.length
        : pickerRemainingIds.length > 0
          ? pickerCandidates.length - pickerRemainingIds.length
          : 0;
  const pickerProgressLabel = language === "ko" ? "뽑기 현황" : "Progress";
  const pickerProgressText =
    language === "ko"
      ? `${pickerGender === "all" ? "전체 학생" : "선발 대상"} ${pickerCandidates.length}명 중 현재 ${pickerDrawnCount}명 뽑음`
      : `${pickerDrawnCount} of ${pickerCandidates.length} ${pickerGender === "all" ? "students" : "eligible students"} drawn`;
  const pickerCycleCompleteMessage =
    pickerGender === "all"
      ? language === "ko"
        ? "모든 학생이 뽑혔습니다. 지금부터 새로운 학생 랜덤 뽑기를 시작합니다."
        : "All students have been drawn. A new random picker cycle will start now."
      : language === "ko"
        ? "선택한 조건의 학생을 모두 뽑았습니다. 지금부터 새로운 학생 랜덤 뽑기를 시작합니다."
        : "All matching students have been drawn. A new random picker cycle will start now.";
  const pickerPreviousDrawIds = pickerLastDrawIdsByScope[pickerScopeKey] ?? [];

  const ensureAudioReady = async () => {
    if (!audioContextRef.current) {
      audioContextRef.current = getAudioContext();
    }

    if (audioContextRef.current?.state === "suspended") {
      await audioContextRef.current.resume().catch(() => undefined);
    }

    return audioContextRef.current;
  };

  const playTimerCompleteSound = async () => {
    const audioContext = await ensureAudioReady();

    if (!audioContext) {
      return;
    }

    const notes = [783.99, 987.77, 1174.66, 1567.98];
    const baseTime = audioContext.currentTime + 0.05;

    notes.forEach((frequency, index) => {
      const noteStart = baseTime + index * 0.22;
      const noteDuration = 1.4;
      const fadeTime = noteStart + noteDuration;
      const gain = audioContext.createGain();
      const tone = audioContext.createOscillator();
      const shimmer = audioContext.createOscillator();

      tone.type = "triangle";
      tone.frequency.setValueAtTime(frequency, noteStart);

      shimmer.type = "sine";
      shimmer.frequency.setValueAtTime(frequency * 2, noteStart);

      gain.gain.setValueAtTime(0.0001, noteStart);
      gain.gain.exponentialRampToValueAtTime(0.16, noteStart + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.045, noteStart + 0.28);
      gain.gain.exponentialRampToValueAtTime(0.0001, fadeTime);

      tone.connect(gain);
      shimmer.connect(gain);
      gain.connect(audioContext.destination);

      tone.start(noteStart);
      shimmer.start(noteStart);
      tone.stop(fadeTime);
      shimmer.stop(fadeTime);
    });
  };

  const playPickerCelebrationSound = async () => {
    const audioContext = await ensureAudioReady();

    if (!audioContext) {
      return;
    }

    const notes = [659.25, 783.99, 987.77, 1318.51];
    const baseTime = audioContext.currentTime + 0.03;

    notes.forEach((frequency, index) => {
      const noteStart = baseTime + index * 0.08;
      const noteEnd = noteStart + 0.42;
      const gain = audioContext.createGain();
      const lead = audioContext.createOscillator();
      const sparkle = audioContext.createOscillator();

      lead.type = "triangle";
      lead.frequency.setValueAtTime(frequency, noteStart);
      lead.frequency.exponentialRampToValueAtTime(frequency * 1.04, noteEnd);

      sparkle.type = "sine";
      sparkle.frequency.setValueAtTime(frequency * 2, noteStart);

      gain.gain.setValueAtTime(0.0001, noteStart);
      gain.gain.exponentialRampToValueAtTime(0.13, noteStart + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.04, noteStart + 0.16);
      gain.gain.exponentialRampToValueAtTime(0.0001, noteEnd);

      lead.connect(gain);
      sparkle.connect(gain);
      gain.connect(audioContext.destination);

      lead.start(noteStart);
      sparkle.start(noteStart);
      lead.stop(noteEnd);
      sparkle.stop(noteEnd);
    });
  };
  const timer = useClassroomTimer({
    initialMinutes: appData.preferences.timerMinutes,
    onMinutesChange: (timerMinutes) => {
      setAppData((current) => ({
        ...current,
        preferences: {
          ...current.preferences,
          timerMinutes,
        },
      }));
    },
    onComplete: () => {
      void playTimerCompleteSound();
    },
  });

  useEffect(() => {
    return () => {
      if (pickerCelebrationTimeoutRef.current) {
        window.clearTimeout(pickerCelebrationTimeoutRef.current);
      }

      if (audioContextRef.current) {
        void audioContextRef.current.close().catch(() => undefined);
      }
    };
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- A scope change must clear stale picker output after the selection commits.
    setPickerResult([]);
    setPickerCelebrationOpen(false);
    setStatusMessage("");
    setErrorMessage("");
  }, [pickerGender, selectedClassId]);

  const clearMessages = () => {
    setStatusMessage("");
    setErrorMessage("");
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

  const handleSelectClass = (classId: string) => {
    clearMessages();
    setSelectedClassId(classId);

    setAppData((current) => ({
      ...current,
      preferences: {
        ...current.preferences,
        recentClassId: classId,
      },
    }));

    const nextClass = classes.find((item) => item.id === classId);
    const nextSeatPlans = appData.seatPlansByClass[classId] ?? [];
    setSelectedSeatPlanId(nextClass?.lastViewedSeatPlanId ?? nextSeatPlans[0]?.id ?? "");
  };

  const handleSelectSeatPlan = (seatPlanId: string) => {
    if (!selectedClass) {
      return;
    }

    setSelectedSeatPlanId(seatPlanId);
    setAppData((current) => ({
      ...current,
      classes: current.classes.map((item) =>
        item.id === selectedClass.id
          ? {
              ...item,
              lastViewedSeatPlanId: seatPlanId,
              updatedAt: new Date().toISOString(),
            }
          : item,
      ),
    }));
  };

  const handleDrawStudents = async () => {
    if (pickerDrawingRef.current) {
      return;
    }

    pickerDrawingRef.current = true;
    setPickerIsDrawing(true);
    clearMessages();

    try {
      if (pickerCandidates.length === 0) {
        setPickerResult([]);
        setErrorMessage(t("noMatchingStudents"));
        return;
      }

      const activePoolIds =
        pickerRemainingIds.length > 0
          ? pickerRemainingIds
          : pickerCandidates.map((student) => student.id);
      const activePool = activePoolIds
        .map((id) => pickerCandidateMap.get(id))
        .filter((student): student is StudentRecord => Boolean(student));
      const drawCount = Math.min(activePool.length, pickerCount) as PickerDrawCount;
      const drawn = drawRandomStudents(activePool, "all", drawCount, pickerPreviousDrawIds);
      const drawnIds = new Set(drawn.map((student) => student.id));
      const nextRemainingIds = activePoolIds.filter((id) => !drawnIds.has(id));

      if (drawn.length === 0) {
        setPickerResult([]);
        setErrorMessage(t("noMatchingStudents"));
        return;
      }

      setPickerResult(drawn);
      setPickerLastDrawIdsByScope((current) => ({
        ...current,
        [pickerScopeKey]: drawn.map((student) => student.id),
      }));
      setPickerRemainingIdsByScope((current) => ({
        ...current,
        [pickerScopeKey]: nextRemainingIds,
      }));
      setPickerCycleCompletedByScope((current) => ({
        ...current,
        [pickerScopeKey]: nextRemainingIds.length === 0,
      }));
      setPickerAnimationKey((current) => current + 1);
      setPickerCelebrationOpen(true);
      await playPickerCelebrationSound();

      if (pickerCelebrationTimeoutRef.current) {
        window.clearTimeout(pickerCelebrationTimeoutRef.current);
      }

      pickerCelebrationTimeoutRef.current = window.setTimeout(() => {
        setPickerCelebrationOpen(false);
      }, 2200);

      if (nextRemainingIds.length === 0) {
        setStatusMessage(pickerCycleCompleteMessage);
      }
    } finally {
      pickerDrawingRef.current = false;
      setPickerIsDrawing(false);
    }
  };

  if (!localDataReady) {
    return null;
  }

  return (
    <main className={styles.shell}>
      <div className={styles.frame}>
        <section className={styles.hero}>
          <div className={styles.heroCopy}>
            <span className={styles.eyebrow}>{t("classroomTools")}</span>
            <div className={styles.titleRow}>
              <h1 className={styles.title}>{t("appTitle")}</h1>
              <span className={styles.versionText}>{APP_VERSION}</span>
            </div>
            <p className={styles.subtitle}>{t("appSubtitle")}</p>
            <div className={styles.heroMetaRow}>
              <p className={styles.heroCompactNote}>{t("localModeCompact")}</p>
              <span className={styles.pill}>{t("localStatus")}</span>
            </div>
          </div>
          <div className={styles.heroActions}>
            <UpdateHistory language={language} />
            <LanguageSwitch
              language={language}
              onChange={handleLanguageChange}
              labels={{ language: t("language"), korean: t("korean"), english: t("english") }}
            />
            <Link className={styles.button} href="/manage">
              {t("managePage")}
            </Link>
          </div>
        </section>

        <div className={styles.statusStack} aria-live="polite" aria-atomic="true">
          {statusMessage ? (
            <div className={clsx(styles.status, styles.statusSuccess)} role="status">
              {statusMessage}
            </div>
          ) : null}
          {errorMessage ? (
            <div className={clsx(styles.status, styles.statusError)} role="alert">
              {errorMessage}
            </div>
          ) : null}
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
              <Link className={styles.ghostButton} href="/manage?section=backup">
                {t("openBackup")}
              </Link>
            </div>
          </section>
        ) : null}

        <SeatPlanSection
          classes={classes}
          currentLayout={currentLayout}
          language={language}
          onSelectClass={handleSelectClass}
          onSelectSeatPlan={handleSelectSeatPlan}
          seatPlans={seatPlans}
          selectedClass={selectedClass}
          selectedClassId={selectedClassId}
          selectedSeatPlan={selectedSeatPlan}
          selectedSeatPlanId={selectedSeatPlanId}
          t={t}
        />

        <div className={styles.homeToolGrid}>
          <RandomPickerSection
            animationKey={pickerAnimationKey}
            candidates={pickerCandidates}
            celebrationOpen={pickerCelebrationOpen}
            count={pickerCount}
            gender={pickerGender}
            isDrawing={pickerIsDrawing}
            onCountChange={setPickerCount}
            onDraw={() => {
              void handleDrawStudents();
            }}
            onGenderChange={setPickerGender}
            progressLabel={pickerProgressLabel}
            progressText={pickerProgressText}
            result={pickerResult}
            selectedClass={selectedClass}
            students={students}
            t={t}
          />

          <TimerSection onStart={ensureAudioReady} t={t} timer={timer} />
        </div>
      </div>

    </main>
  );
}
