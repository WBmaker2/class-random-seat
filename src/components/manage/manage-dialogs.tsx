import { ReactNode, RefObject, useEffect, useRef } from "react";
import clsx from "clsx";
import { SeatGrid, StatCard } from "@/components/shared-app-ui";
import styles from "@/components/dashboard-app.module.css";
import { Translation } from "@/lib/i18n";
import { getSeatCapacity } from "@/lib/layout";
import { ClassDraft } from "@/lib/types";

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function getFocusableElements(container: HTMLElement | null) {
  if (!container) {
    return [];
  }

  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (element) => !element.hasAttribute("disabled") && element.tabIndex !== -1,
  );
}

function useDialogKeyboard(onClose: () => void, initialFocusRef: RefObject<HTMLElement | null>) {
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    const focusTimer = window.setTimeout(() => initialFocusRef.current?.focus(), 0);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }

      if (event.key !== "Tab") {
        return;
      }

      const focusable = getFocusableElements(dialog);
      const first = focusable[0];
      const last = focusable.at(-1);

      if (!first || !last) {
        event.preventDefault();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [initialFocusRef, onClose]);

  return dialogRef;
}

type ClassDialogProps = {
  draft: ClassDraft;
  mode: "create" | "edit";
  onClose: () => void;
  onDraftChange: (draft: ClassDraft) => void;
  onSave: () => void;
  t: Translation;
};

export function ClassDialog({ draft, mode, onClose, onDraftChange, onSave, t }: ClassDialogProps) {
  const cancelRef = useRef<HTMLButtonElement | null>(null);
  const dialogRef = useDialogKeyboard(onClose, cancelRef);

  return (
    <div className={styles.dialogBackdrop} onClick={onClose}>
      <div
        aria-describedby="class-dialog-description"
        aria-labelledby="class-dialog-title"
        aria-modal="true"
        className={styles.dialog}
        onClick={(event) => event.stopPropagation()}
        ref={dialogRef}
        role="dialog"
      >
        <div className={styles.cardHeader}>
          <div>
            <h2 className={styles.cardTitle} id="class-dialog-title">
              {mode === "create" ? t("createClass") : t("editClass")}
            </h2>
            <p className={styles.muted} id="class-dialog-description">
              {t("layoutSettings")}
            </p>
          </div>
          <button className={styles.ghostButton} onClick={onClose} ref={cancelRef} type="button">
            {t("cancel")}
          </button>
        </div>

        <div className={styles.fieldGrid}>
          <div className={styles.field}>
            <label className={styles.label} htmlFor="class-name-manage">
              {t("className")}
            </label>
            <input
              className={styles.input}
              id="class-name-manage"
              onChange={(event) => onDraftChange({ ...draft, name: event.target.value })}
              value={draft.name}
            />
          </div>
          <div className={styles.field}>
            <label className={styles.label} htmlFor="class-memo-manage">
              {t("classMemo")}
            </label>
            <textarea
              className={styles.textarea}
              id="class-memo-manage"
              onChange={(event) => onDraftChange({ ...draft, memo: event.target.value })}
              value={draft.memo}
            />
          </div>
          <div className={styles.fieldGrid}>
            <div className={styles.field}>
              <span className={styles.label}>{t("rows")}</span>
              <div className={styles.toggleGroup}>
                {[1, 2, 3, 4, 5].map((rows) => (
                  <button
                    aria-pressed={draft.layoutTemplate.rows === rows}
                    className={clsx(
                      styles.chipButton,
                      draft.layoutTemplate.rows === rows && styles.chipButtonActive,
                    )}
                    key={rows}
                    onClick={() =>
                      onDraftChange({
                        ...draft,
                        layoutTemplate: { ...draft.layoutTemplate, rows },
                      })
                    }
                    type="button"
                  >
                    {rows}
                  </button>
                ))}
              </div>
              <p className={styles.helper}>{t("rowsHelper")}</p>
            </div>
            <div className={styles.field}>
              <span className={styles.label}>{t("pairsPerRow")}</span>
              <div className={styles.toggleGroup}>
                {[1, 2, 3].map((pairsPerRow) => (
                  <button
                    aria-pressed={draft.layoutTemplate.pairsPerRow === pairsPerRow}
                    className={clsx(
                      styles.chipButton,
                      draft.layoutTemplate.pairsPerRow === pairsPerRow && styles.chipButtonActive,
                    )}
                    key={pairsPerRow}
                    onClick={() =>
                      onDraftChange({
                        ...draft,
                        layoutTemplate: { ...draft.layoutTemplate, pairsPerRow },
                      })
                    }
                    type="button"
                  >
                    {pairsPerRow}
                  </button>
                ))}
              </div>
              <p className={styles.helper}>{t("pairsHelper")}</p>
            </div>
          </div>
          <div className={styles.gridStats}>
            <StatCard label={t("rows")} value={`${draft.layoutTemplate.rows}`} />
            <StatCard label={t("pairsPerRow")} value={`${draft.layoutTemplate.pairsPerRow}`} />
            <StatCard label={t("totalSeats")} value={`${getSeatCapacity(draft.layoutTemplate)}`} />
          </div>
          <div className={styles.layoutPreview}>
            <div className={styles.itemHead}>
              <div>
                <h3 className={styles.cardTitle}>{t("livePreview")}</h3>
                <p className={styles.muted}>{t("seatMapLegend")}</p>
              </div>
            </div>
            <SeatGrid emptyLabel={t("emptySeat")} layout={draft.layoutTemplate} />
          </div>
          <div className={styles.inlineActions}>
            <button className={styles.button} onClick={onSave} type="button">
              {t("save")}
            </button>
            <button className={styles.ghostButton} onClick={onClose} type="button">
              {t("cancel")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

type ConfirmationDialogProps = {
  children?: ReactNode;
  confirmLabel: string;
  description: string;
  onClose: () => void;
  onConfirm: () => void;
  t: Translation;
  title: string;
};

export function ConfirmationDialog({
  children,
  confirmLabel,
  description,
  onClose,
  onConfirm,
  t,
  title,
}: ConfirmationDialogProps) {
  const cancelRef = useRef<HTMLButtonElement | null>(null);
  const dialogRef = useDialogKeyboard(onClose, cancelRef);

  return (
    <div className={styles.dialogBackdrop} onClick={onClose}>
      <div
        aria-describedby="confirm-dialog-description"
        aria-labelledby="confirm-dialog-title"
        aria-modal="true"
        className={styles.dialog}
        onClick={(event) => event.stopPropagation()}
        ref={dialogRef}
        role="dialog"
      >
        <div className={styles.cardHeader}>
          <div>
            <h2 className={styles.cardTitle} id="confirm-dialog-title">
              {title}
            </h2>
            <p className={styles.muted} id="confirm-dialog-description">
              {description}
            </p>
          </div>
        </div>
        {children ? <div className={styles.fieldGrid}>{children}</div> : null}
        <div className={styles.inlineActions}>
          <button className={styles.ghostButton} onClick={onClose} ref={cancelRef} type="button">
            {t("cancel")}
          </button>
          <button className={styles.button} onClick={onConfirm} type="button">
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
