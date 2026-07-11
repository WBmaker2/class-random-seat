import { RefObject } from "react";
import clsx from "clsx";
import styles from "@/components/dashboard-app.module.css";
import { ImportRowError } from "@/lib/student-import";
import { Translation } from "@/lib/i18n";
import { ClassroomRecord, Gender, StudentDraft, StudentRecord } from "@/lib/types";

type StudentPanelProps = {
  editingStudentId: string | null;
  importErrors: ImportRowError[];
  importText: string;
  importWarning: string;
  onDeleteStudent: (student: StudentRecord) => void;
  onEditStudent: (student: StudentRecord) => void;
  onImport: () => void;
  onImportTextChange: (value: string) => void;
  onSearchChange: (value: string) => void;
  onStudentDraftChange: (draft: StudentDraft) => void;
  onStudentSubmit: () => void;
  onStopEditing: () => void;
  searchQuery: string;
  selectedClass: ClassroomRecord | null;
  studentDraft: StudentDraft;
  studentNameInputRef: RefObject<HTMLInputElement | null>;
  students: StudentRecord[];
  t: Translation;
};

function importErrorLabel(error: ImportRowError, t: Translation) {
  if (error.code === "blank-row") {
    return `${error.row}${t("importRowSuffix")}: ${t("importBlankRow")}`;
  }

  if (error.code === "blank-name") {
    return `${error.row}${t("importRowSuffix")}: ${t("importBlankName")}`;
  }

  return `${error.row}${t("importRowSuffix")}: ${t("importUnknownGender")} (${error.value})`;
}

export function StudentPanel({
  editingStudentId,
  importErrors,
  importText,
  importWarning,
  onDeleteStudent,
  onEditStudent,
  onImport,
  onImportTextChange,
  onSearchChange,
  onStudentDraftChange,
  onStudentSubmit,
  onStopEditing,
  searchQuery,
  selectedClass,
  studentDraft,
  studentNameInputRef,
  students,
  t,
}: StudentPanelProps) {
  const filteredStudents = students.filter((student) =>
    student.name.toLocaleLowerCase().includes(searchQuery.trim().toLocaleLowerCase()),
  );
  const genderCounts = {
    male: students.filter((student) => student.gender === "male").length,
    female: students.filter((student) => student.gender === "female").length,
  };

  return (
    <section
      className={clsx(styles.card, styles.cardInner, styles.studentPanel)}
      data-testid="manage-section-students"
    >
      <div className={styles.cardHeader}>
        <div>
          <h2 className={styles.cardTitle}>{t("students")}</h2>
          <p className={styles.muted}>{selectedClass ? selectedClass.name : t("noClassSelected")}</p>
        </div>
      </div>
      {!selectedClass ? (
        <div className={styles.emptyState}>{t("noClassSelected")}</div>
      ) : (
        <div className={styles.fieldGrid}>
          <div className={styles.fieldRow}>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="student-name-manage">
                {t("studentName")}
              </label>
              <input
                className={styles.input}
                id="student-name-manage"
                onChange={(event) => onStudentDraftChange({ ...studentDraft, name: event.target.value })}
                ref={studentNameInputRef}
                value={studentDraft.name}
              />
            </div>
            <div className={styles.field}>
              <span className={styles.label}>{t("gender")}</span>
              <div className={styles.toggleGroup}>
                {(["male", "female"] as Gender[]).map((gender) => (
                  <button
                    aria-pressed={studentDraft.gender === gender}
                    className={clsx(
                      styles.chipButton,
                      studentDraft.gender === gender && styles.chipButtonActive,
                    )}
                    key={gender}
                    onClick={() => onStudentDraftChange({ ...studentDraft, gender })}
                    type="button"
                  >
                    {gender === "male" ? t("male") : t("female")}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className={styles.inlineActions}>
            <button className={styles.button} onClick={onStudentSubmit} type="button">
              {editingStudentId ? t("editStudent") : t("addStudent")}
            </button>
            {editingStudentId ? (
              <button className={styles.ghostButton} onClick={onStopEditing} type="button">
                {t("cancel")}
              </button>
            ) : null}
          </div>

          <div className={styles.bulkImportPanel}>
            <div className={styles.itemHead}>
              <div>
                <h3 className={styles.cardTitle}>{t("bulkImport")}</h3>
                <p className={styles.muted}>{t("bulkImportHint")}</p>
              </div>
            </div>
            <textarea
              className={styles.textarea}
              id="student-import-manage"
              onChange={(event) => onImportTextChange(event.target.value)}
              placeholder={t("bulkImportExample")}
              value={importText}
            />
            <div className={styles.inlineActions}>
              <button className={styles.ghostButton} onClick={onImport} type="button">
                {t("importStudents")}
              </button>
            </div>
            {importWarning ? (
              <p className={styles.importWarning} data-testid="student-import-warning" role="status">
                {importWarning}
              </p>
            ) : null}
            {importErrors.length > 0 ? (
              <ul className={styles.importErrors}>
                {importErrors.map((error) => (
                  <li key={`${error.row}-${error.code}`}>{importErrorLabel(error, t)}</li>
                ))}
              </ul>
            ) : null}
          </div>

          <div className={styles.gridStats}>
            <div className={styles.statCard}>
              <div className={styles.statLabel}>{t("students")}</div>
              <div className={styles.statValue}>{students.length}</div>
            </div>
            <div className={styles.statCard}>
              <div className={styles.statLabel}>{t("male")}</div>
              <div className={styles.statValue}>{genderCounts.male}</div>
            </div>
            <div className={styles.statCard}>
              <div className={styles.statLabel}>{t("female")}</div>
              <div className={styles.statValue}>{genderCounts.female}</div>
            </div>
          </div>

          <label className={styles.srOnly} htmlFor="student-search-manage">
            {t("searchStudents")}
          </label>
          <input
            className={styles.input}
            id="student-search-manage"
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder={t("searchStudents")}
            type="search"
            value={searchQuery}
          />
          {students.length === 0 ? (
            <div className={styles.emptyState}>{t("emptyStudents")}</div>
          ) : (
            <div className={styles.studentListScroll}>
              <div className={styles.list}>
                {filteredStudents.map((student) => (
                  <div className={styles.studentItem} key={student.id}>
                    <div className={styles.itemHead}>
                      <span className={styles.itemTitle}>{student.name}</span>
                      <div className={styles.studentMeta}>
                        <span
                          className={clsx(
                            styles.genderDot,
                            student.gender === "male" ? styles.genderDotMale : styles.genderDotFemale,
                          )}
                        />
                        {student.gender === "male" ? t("male") : t("female")}
                      </div>
                    </div>
                    <div className={styles.studentActions}>
                      <button className={styles.ghostButton} onClick={() => onEditStudent(student)} type="button">
                        {t("editStudent")}
                      </button>
                      <button className={styles.ghostButton} onClick={() => onDeleteStudent(student)} type="button">
                        {t("delete")}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              {filteredStudents.length === 0 ? <p className={styles.helper}>{t("noSearchResults")}</p> : null}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
