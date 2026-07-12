import clsx from "clsx";
import styles from "@/components/dashboard-app.module.css";
import { Translation } from "@/lib/i18n";
import { getSeatCapacity } from "@/lib/layout";
import { ClassroomRecord } from "@/lib/types";

type ClassPanelProps = {
  classes: ClassroomRecord[];
  onCreateClass: () => void;
  onDeleteClass: (classroom: ClassroomRecord) => void;
  onSelectClass: (classId: string) => void;
  selectedClassId: string;
  t: Translation;
};

export function ClassPanel({
  classes,
  onCreateClass,
  onDeleteClass,
  onSelectClass,
  selectedClassId,
  t,
}: ClassPanelProps) {
  return (
    <section className={clsx(styles.card, styles.cardInner)} data-testid="manage-section-classes">
      <div className={styles.cardHeader}>
        <div>
          <h2 className={styles.cardTitle}>{t("classPanel")}</h2>
          <p className={styles.muted}>{t("manageClassHint")}</p>
        </div>
        <button className={styles.button} data-testid="create-class-button" onClick={onCreateClass} type="button">
          {t("createClass")}
        </button>
      </div>
      {classes.length === 0 ? <div className={styles.emptyState}>{t("emptyClasses")}</div> : null}
      <div className={styles.list}>
        {classes.map((classroom) => (
          <div className={styles.manageListItem} key={classroom.id}>
            <button
              aria-pressed={selectedClassId === classroom.id}
              className={clsx(
                styles.planItem,
                selectedClassId === classroom.id && styles.planItemActive,
              )}
              data-testid={`class-select-${classroom.id}`}
              onClick={() => onSelectClass(classroom.id)}
              type="button"
            >
              <div className={styles.itemHead}>
                <span className={styles.itemTitle}>{classroom.name}</span>
                <span className={styles.pill}>{getSeatCapacity(classroom.layoutTemplate)}</span>
              </div>
              <div className={styles.itemMeta}>
                {classroom.layoutTemplate.rows} {t("rows")} / {classroom.layoutTemplate.pairsPerRow}{" "}
                {t("pairsPerRow")}
              </div>
            </button>
            <button
              aria-label={`${t("deleteClass")}: ${classroom.name}`}
              className={styles.ghostButton}
              onClick={() => onDeleteClass(classroom)}
              type="button"
            >
              {t("delete")}
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}
