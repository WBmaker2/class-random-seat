"use client";

import clsx from "clsx";
import styles from "@/components/dashboard-app.module.css";
import { Translation } from "@/lib/i18n";
import {
  ClassroomRecord,
  PickerDrawCount,
  PickerGenderFilter,
  StudentRecord,
} from "@/lib/types";

type RandomPickerSectionProps = {
  animationKey: number;
  candidates: StudentRecord[];
  celebrationOpen: boolean;
  count: PickerDrawCount;
  gender: PickerGenderFilter;
  isDrawing: boolean;
  onDraw: () => void;
  onGenderChange: (gender: PickerGenderFilter) => void;
  onCountChange: (count: PickerDrawCount) => void;
  progressLabel: string;
  progressText: string;
  result: StudentRecord[];
  selectedClass: ClassroomRecord | null;
  students: StudentRecord[];
  t: Translation;
};

export function RandomPickerSection({
  animationKey,
  candidates,
  celebrationOpen,
  count,
  gender,
  isDrawing,
  onDraw,
  onGenderChange,
  onCountChange,
  progressLabel,
  progressText,
  result,
  selectedClass,
  students,
  t,
}: RandomPickerSectionProps) {
  return (
    <>
      <section className={clsx(styles.card, styles.cardInner)}>
        <div className={styles.cardHeader}>
          <div>
            <h2 className={styles.cardTitle}>{t("randomPicker")}</h2>
            <p className={styles.muted}>{selectedClass ? selectedClass.name : t("noClassSelected")}</p>
          </div>
        </div>
        <div className={styles.fieldGrid}>
          <div className={styles.field}>
            <span className={styles.label}>{t("pickerGender")}</span>
            <div className={styles.toggleGroup}>
              {([
                ["all", t("pickerAll")],
                ["male", t("male")],
                ["female", t("female")],
              ] as [PickerGenderFilter, string][]).map(([filter, label]) => (
                <button
                  key={filter}
                  className={clsx(styles.pickerButton, gender === filter && styles.pickerButtonActive)}
                  aria-pressed={gender === filter}
                  onClick={() => onGenderChange(filter)}
                  type="button"
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className={styles.field}>
            <span className={styles.label}>{t("pickerCount")}</span>
            <div className={styles.toggleGroup}>
              {[1, 2, 3, 4, 5].map((nextCount) => (
                <button
                  key={nextCount}
                  className={clsx(styles.pickerButton, count === nextCount && styles.pickerButtonActive)}
                  aria-pressed={count === nextCount}
                  onClick={() => onCountChange(nextCount as PickerDrawCount)}
                  type="button"
                >
                  {nextCount}
                </button>
              ))}
            </div>
          </div>

          <button
            aria-busy={isDrawing}
            className={clsx(styles.button, styles.giPulse)}
            data-testid="draw-students-button"
            disabled={students.length === 0 || isDrawing}
            onClick={onDraw}
            type="button"
          >
            {isDrawing ? t("drawing") : t("drawNow")}
          </button>

          {candidates.length > 0 ? (
            <div className={styles.pickerProgressCard}>
              <span className={styles.pickerProgressLabel}>{progressLabel}</span>
              <span className={styles.pickerProgressValue}>{progressText}</span>
            </div>
          ) : null}

          {result.length === 0 ? (
            <div className={styles.emptyState}>{t("noPickerResult")}</div>
          ) : (
            <div
              className={styles.pickerResults}
              data-testid="picker-results"
              key={animationKey}
              role="status"
            >
              {result.map((student) => (
                <div
                  className={clsx(
                    styles.pickerResultItem,
                    result.length === 1 && styles.pickerResultItemPrimary,
                  )}
                  data-student-id={student.id}
                  key={student.id}
                >
                  <div className={styles.pickerResultBody}>
                    <span className={styles.pickerResultName}>{student.name}</span>
                    <span className={styles.pickerResultGender}>
                      {student.gender === "male" ? t("male") : t("female")}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {celebrationOpen && result.length > 0 ? (
        <div className={styles.pickerCelebrationBackdrop}>
          <div className={styles.pickerCelebrationModal} key={animationKey}>
            <span className={styles.eyebrow}>{t("drawSummary")}</span>
            <div
              className={clsx(
                styles.pickerCelebrationNames,
                result.length === 1 && styles.pickerCelebrationNamesSingle,
              )}
            >
              {result.map((student) => (
                <div className={styles.pickerCelebrationCard} key={student.id}>
                  <span className={styles.pickerCelebrationName}>{student.name}</span>
                  <span className={styles.pickerCelebrationMeta}>
                    {student.gender === "male" ? t("male") : t("female")}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
