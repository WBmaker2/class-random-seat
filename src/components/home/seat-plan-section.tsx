"use client";

import clsx from "clsx";
import styles from "@/components/dashboard-app.module.css";
import { SeatGrid } from "@/components/shared-app-ui";
import { Translation } from "@/lib/i18n";
import { getSeatCapacity } from "@/lib/layout";
import { ClassroomRecord, Language, LayoutTemplate, SeatPlanRecord } from "@/lib/types";

function formatDate(value: string | undefined, language: Language) {
  if (!value) {
    return "";
  }

  return new Intl.DateTimeFormat(language === "ko" ? "ko-KR" : "en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

type SeatPlanSectionProps = {
  classes: ClassroomRecord[];
  currentLayout: LayoutTemplate;
  language: Language;
  onSelectClass: (classId: string) => void;
  onSelectSeatPlan: (seatPlanId: string) => void;
  seatPlans: SeatPlanRecord[];
  selectedClass: ClassroomRecord | null;
  selectedClassId: string;
  selectedSeatPlan: SeatPlanRecord | null;
  selectedSeatPlanId: string;
  t: Translation;
};

export function SeatPlanSection({
  classes,
  currentLayout,
  language,
  onSelectClass,
  onSelectSeatPlan,
  seatPlans,
  selectedClass,
  selectedClassId,
  selectedSeatPlan,
  selectedSeatPlanId,
  t,
}: SeatPlanSectionProps) {
  return (
    <section className={clsx(styles.card, styles.cardInner)}>
      <div className={styles.cardHeader}>
        <div>
          <h2 className={styles.cardTitle}>{t("seatPlans")}</h2>
          <p className={styles.muted}>
            {selectedClass ? `${selectedClass.name} · ${t("mostRecentFallback")}` : t("noClassSelected")}
          </p>
        </div>
      </div>

      {classes.length > 0 ? (
        <div className={styles.fieldGrid}>
          <div className={styles.field}>
            <span className={styles.label}>{t("classPanel")}</span>
            <div className={styles.toggleGroup}>
              {classes.map((classroom) => (
                <button
                  key={classroom.id}
                  className={clsx(
                    styles.chipButton,
                    selectedClassId === classroom.id && styles.chipButtonActive,
                  )}
                  aria-pressed={selectedClassId === classroom.id}
                  onClick={() => onSelectClass(classroom.id)}
                  type="button"
                >
                  {classroom.name}
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      {!selectedClass ? (
        <div className={styles.emptyState}>{t("homeManageHint")}</div>
      ) : (
        <div className={styles.mainGrid}>
          {seatPlans.length > 0 ? (
            <div className={styles.field}>
              <span className={styles.label}>{t("monthHistory")}</span>
              <div className={styles.toggleGroup}>
                {seatPlans.map((seatPlan) => (
                  <button
                    key={seatPlan.id}
                    className={clsx(
                      styles.tabButton,
                      selectedSeatPlanId === seatPlan.id && styles.tabButtonActive,
                    )}
                    aria-pressed={selectedSeatPlanId === seatPlan.id}
                    onClick={() => onSelectSeatPlan(seatPlan.id)}
                    type="button"
                  >
                    {seatPlan.title}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className={styles.emptyState}>{t("emptySeatPlans")}</div>
          )}

          <div className={styles.layoutPreview}>
            <div className={styles.itemHead}>
              <div>
                <h3 className={styles.cardTitle}>{t("seatPreviewTitle")}</h3>
                <p className={styles.muted}>{t("seatMapLegend")}</p>
              </div>
              <div className={styles.statusStack}>
                <span className={styles.pill}>
                  {t("totalSeats")} {getSeatCapacity(currentLayout)}
                </span>
                {selectedSeatPlan ? (
                  <span className={styles.pill}>
                    {selectedSeatPlan.title} · {formatDate(selectedSeatPlan.createdAt, language)}
                  </span>
                ) : null}
              </div>
            </div>
            <SeatGrid
              emptyLabel={t("emptySeat")}
              seats={selectedSeatPlan?.seats}
              layout={currentLayout}
            />
          </div>
        </div>
      )}
    </section>
  );
}
