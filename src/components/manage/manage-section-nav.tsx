import clsx from "clsx";
import styles from "@/components/dashboard-app.module.css";
import { Translation } from "@/lib/i18n";

export type ManageSection = "classes" | "students" | "seatPlans" | "backup";

type ManageSectionNavProps = {
  activeSection: ManageSection;
  onChange: (section: ManageSection) => void;
  t: Translation;
};

const sections: { id: ManageSection; labelKey: string }[] = [
  { id: "classes", labelKey: "classPanel" },
  { id: "students", labelKey: "students" },
  { id: "seatPlans", labelKey: "seatPlans" },
  { id: "backup", labelKey: "backup" },
];

export function ManageSectionNav({ activeSection, onChange, t }: ManageSectionNavProps) {
  return (
    <nav aria-label={t("manageSectionNav")} className={styles.manageSectionNav}>
      {sections.map((section) => (
        <button
          aria-current={activeSection === section.id ? "page" : undefined}
          className={clsx(styles.tabButton, activeSection === section.id && styles.tabButtonActive)}
          key={section.id}
          onClick={() => onChange(section.id)}
          type="button"
        >
          {t(section.labelKey)}
        </button>
      ))}
    </nav>
  );
}
