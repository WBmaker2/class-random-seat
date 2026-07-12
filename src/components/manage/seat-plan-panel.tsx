import clsx from "clsx";
import { SeatGrid } from "@/components/shared-app-ui";
import styles from "@/components/dashboard-app.module.css";
import { Translation } from "@/lib/i18n";
import { getSeatCapacity } from "@/lib/layout";
import {
  ClassroomRecord,
  Language,
  LayoutTemplate,
  SeatAssignment,
  SeatAssignmentMode,
  SeatPlanRecord,
  StudentRecord,
} from "@/lib/types";

type SeatPlanPanelProps = {
  assignmentMode: SeatAssignmentMode;
  canUndo: boolean;
  currentLayout: LayoutTemplate;
  language: Language;
  onAssignmentModeChange: (mode: SeatAssignmentMode) => void;
  onClearSelection: () => void;
  onCreateSeatPlan: () => void;
  onDeleteSeatPlan: (seatPlan: SeatPlanRecord) => void;
  onEditClass: () => void;
  onRerandomize: () => void;
  onSelectSeatPlan: (seatPlanId: string) => void;
  onSwapSelectedSeats: () => void;
  onToggleSeatSelection: (seatId: string) => void;
  onUndo: () => void;
  seatPlanTitle: string;
  seatPlans: SeatPlanRecord[];
  selectedClass: ClassroomRecord | null;
  selectedSeatPlan: SeatPlanRecord | null;
  selectedSeatPlanId: string;
  selectedSwapSeatIds: string[];
  selectedSwapSeats: SeatAssignment[];
  selectionAnnouncement: string;
  setSeatPlanTitle: (title: string) => void;
  students: StudentRecord[];
  t: Translation;
};

function formatDate(value: string, language: Language) {
  return new Intl.DateTimeFormat(language === "ko" ? "ko-KR" : "en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function formatSeatDescription(
  seat: Pick<SeatAssignment, "row" | "pair" | "side" | "studentName">,
  language: Language,
  emptyLabel: string,
) {
  const side = seat.side === "left" ? (language === "ko" ? "왼쪽" : "left") : language === "ko" ? "오른쪽" : "right";
  const position = language === "ko" ? `${seat.row}행 ${seat.pair}짝 ${side}` : `Row ${seat.row}, pair ${seat.pair}, ${side}`;

  return `${position}, ${seat.studentName ?? emptyLabel}`;
}

export function SeatPlanPanel({
  assignmentMode,
  canUndo,
  currentLayout,
  language,
  onAssignmentModeChange,
  onClearSelection,
  onCreateSeatPlan,
  onDeleteSeatPlan,
  onEditClass,
  onRerandomize,
  onSelectSeatPlan,
  onSwapSelectedSeats,
  onToggleSeatSelection,
  onUndo,
  seatPlanTitle,
  seatPlans,
  selectedClass,
  selectedSeatPlan,
  selectedSeatPlanId,
  selectedSwapSeatIds,
  selectedSwapSeats,
  selectionAnnouncement,
  setSeatPlanTitle,
  students,
  t,
}: SeatPlanPanelProps) {
  return (
    <section className={clsx(styles.card, styles.cardInner)} data-testid="manage-section-seat-plans">
      <div className={styles.cardHeader}>
        <div>
          <h2 className={styles.cardTitle}>{t("seatPlans")}</h2>
          <p className={styles.muted}>{selectedClass ? selectedClass.name : t("noClassSelected")}</p>
        </div>
        {selectedClass ? (
          <button className={styles.ghostButton} onClick={onEditClass} type="button">
            {t("updateLayout")}
          </button>
        ) : null}
      </div>

      {!selectedClass ? (
        <div className={styles.emptyState}>{t("noClassSelected")}</div>
      ) : (
        <div className={styles.mainGrid}>
          <div className={styles.fieldRow}>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="seat-plan-title-manage">
                {t("seatPlanTitle")}
              </label>
              <input
                className={styles.input}
                data-testid="seat-plan-title-input"
                id="seat-plan-title-manage"
                onChange={(event) => setSeatPlanTitle(event.target.value)}
                placeholder={t("seatPlanHint")}
                value={seatPlanTitle}
              />
            </div>
            <div className={styles.field}>
              <span className={styles.label}>{t("assignmentMode")}</span>
              <div className={styles.toggleGroup}>
                {([
                  ["random", t("assignmentRandom")],
                  ["mixed_pairs_preferred", t("assignmentMixed")],
                ] as [SeatAssignmentMode, string][]).map(([mode, label]) => (
                  <button
                    aria-pressed={assignmentMode === mode}
                    className={clsx(styles.tabButton, assignmentMode === mode && styles.tabButtonActive)}
                    key={mode}
                    onClick={() => onAssignmentModeChange(mode)}
                    type="button"
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className={styles.inlineActions}>
            <button className={styles.button} data-testid="create-seat-plan-button" disabled={students.length === 0} onClick={onCreateSeatPlan} type="button">
              {t("createSeatPlan")}
            </button>
            <button
              className={styles.ghostButton}
              disabled={!selectedSeatPlan || students.length === 0}
              onClick={onRerandomize}
              type="button"
            >
              {t("rerandomizeSeatPlan")}
            </button>
            {canUndo ? (
              <button className={styles.ghostButton} onClick={onUndo} type="button">
                {t("undo")}
              </button>
            ) : null}
            <button
              className={styles.ghostButton}
              disabled={selectedSwapSeatIds.length !== 2}
              onClick={onSwapSelectedSeats}
              type="button"
            >
              {t("swapSelectedSeats")}
            </button>
            {selectedSwapSeatIds.length > 0 ? (
              <button className={styles.ghostButton} onClick={onClearSelection} type="button">
                {t("clearSelection")}
              </button>
            ) : null}
            <span className={styles.pill}>
              {t("totalSeats")} {getSeatCapacity(currentLayout)}
            </span>
          </div>

          {seatPlans.length === 0 ? (
            <div className={styles.emptyState}>{t("emptySeatPlans")}</div>
          ) : (
            <div className={styles.list}>
              {seatPlans.map((seatPlan) => (
                <div className={styles.manageListItem} key={seatPlan.id}>
                  <button
                    aria-pressed={selectedSeatPlanId === seatPlan.id}
                    className={clsx(
                      styles.planItem,
                      selectedSeatPlanId === seatPlan.id && styles.planItemActive,
                    )}
                    data-testid={`seat-plan-select-${seatPlan.id}`}
                    onClick={() => onSelectSeatPlan(seatPlan.id)}
                    type="button"
                  >
                    <div className={styles.itemHead}>
                      <span className={styles.itemTitle}>{seatPlan.title}</span>
                      <span className={styles.pill}>
                        {seatPlan.assignmentMode === "mixed_pairs_preferred"
                          ? t("assignmentMixed")
                          : t("assignmentRandom")}
                      </span>
                    </div>
                    <div className={styles.itemMeta}>
                      {t("generatedAt")} {formatDate(seatPlan.createdAt, language)}
                    </div>
                  </button>
                  <button
                    aria-label={`${t("deleteSeatPlan")}: ${seatPlan.title}`}
                    className={styles.ghostButton}
                    onClick={() => onDeleteSeatPlan(seatPlan)}
                    type="button"
                  >
                    {t("delete")}
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className={styles.layoutPreview}>
            <div className={styles.itemHead}>
              <div>
                <h3 className={styles.cardTitle}>{t("seatPreviewTitle")}</h3>
                <p className={styles.muted}>{t("seatMapLegend")}</p>
              </div>
            </div>
            {selectedSeatPlan ? (
              <div className={styles.selectionStrip}>
                <p className={styles.helper}>{t("swapHint")}</p>
                <div
                  aria-atomic="true"
                  aria-live="polite"
                  className={styles.srOnly}
                  data-testid="seat-selection-announcement"
                >
                  {selectionAnnouncement}
                </div>
                {selectedSwapSeats.length > 0 ? (
                  <div className={styles.selectionChips}>
                    <span className={styles.pill}>{t("selectedStudents")}</span>
                    {selectedSwapSeats.map((seat) => (
                      <span className={styles.pill} key={seat.seatId}>
                        {seat.studentName ?? `${t("emptySeat")} ${seat.row}-${seat.pair} ${seat.side === "left" ? "L" : "R"}`}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}
            <SeatGrid
              emptyLabel={t("emptySeat")}
              getSeatAriaLabel={({ position, assigned, isSelected, emptyLabel }) =>
                [
                  formatSeatDescription(
                    {
                      row: position.row,
                      pair: position.pair,
                      side: position.side,
                      studentName: assigned?.studentName ?? null,
                    },
                    language,
                    emptyLabel,
                  ),
                  isSelected ? (language === "ko" ? "선택됨" : "Selected") : null,
                ]
                  .filter(Boolean)
                  .join(". ")
              }
              layout={currentLayout}
              onSeatClick={selectedSeatPlan ? onToggleSeatSelection : undefined}
              seats={selectedSeatPlan?.seats}
              selectedSeatIds={selectedSwapSeatIds}
            />
          </div>
        </div>
      )}
    </section>
  );
}
