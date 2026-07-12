"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import styles from "@/components/dashboard-app.module.css";
import { Language } from "@/lib/types";
import { UPDATE_HISTORY } from "@/lib/update-history";

type UpdateHistoryProps = {
  language: Language;
};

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

export function UpdateHistory({ language }: UpdateHistoryProps) {
  const [open, setOpen] = useState(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const modalStateRef = useRef<{ bodyOverflow: string; main: HTMLElement | null; mainInert: boolean } | null>(null);
  const korean = language === "ko";
  const title = korean ? "업데이트 내역" : "Update history";
  const closeLabel = korean ? "닫기" : "Close";

  const close = () => {
    setOpen(false);
    window.setTimeout(() => triggerRef.current?.focus(), 0);
  };

  useEffect(() => {
    if (!open) {
      return undefined;
    }

    const dialog = dialogRef.current;
    const main = triggerRef.current?.closest("main") ?? null;
    modalStateRef.current = {
      bodyOverflow: document.body.style.overflow,
      main,
      mainInert: main?.inert ?? false,
    };
    document.body.style.overflow = "hidden";
    if (main) {
      main.inert = true;
    }
    const focusTimer = window.setTimeout(() => getFocusableElements(dialog)[0]?.focus(), 0);
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        window.setTimeout(() => triggerRef.current?.focus(), 0);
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
      const modalState = modalStateRef.current;

      if (modalState) {
        document.body.style.overflow = modalState.bodyOverflow;
        if (modalState.main) {
          modalState.main.inert = modalState.mainInert;
        }
        modalStateRef.current = null;
      }
    };
  }, [open]);

  return (
    <>
      <button className={styles.ghostButton} onClick={() => setOpen(true)} ref={triggerRef} type="button">
        {title}
      </button>
      {open && typeof document !== "undefined"
        ? createPortal(
            <div className={styles.dialogBackdrop} onClick={close}>
              <div
                className={styles.dialog}
                aria-describedby="update-history-description"
                aria-labelledby="update-history-title"
                aria-modal="true"
                onClick={(event) => event.stopPropagation()}
                ref={dialogRef}
                role="dialog"
              >
                <div className={styles.cardHeader}>
                  <div>
                    <h2 className={styles.cardTitle} id="update-history-title">
                      {title}
                    </h2>
                    <p className={styles.muted} id="update-history-description">
                      {korean
                        ? "앱의 주요 개선 사항을 날짜순으로 확인할 수 있습니다."
                        : "Review the app's major improvements by date."}
                    </p>
                  </div>
                  <button className={styles.ghostButton} onClick={close} type="button">
                    {closeLabel}
                  </button>
                </div>

                <div className={styles.updateHistoryMeta}>
                  <span className={styles.pill}>
                    {korean ? "개발 시작" : "Developed"} {UPDATE_HISTORY.developedAt}
                  </span>
                  <span className={styles.pill}>
                    {korean ? "최근 개선" : "Latest improvement"} {UPDATE_HISTORY.latestImprovedAt}
                  </span>
                </div>
                <ol className={styles.updateHistoryList}>
                  {UPDATE_HISTORY.entries.map((entry) => (
                    <li className={styles.updateHistoryItem} key={`${entry.date}-${entry.ko}`}>
                      <div className={styles.itemHead}>
                        <time className={styles.itemTitle} dateTime={entry.date}>
                          {entry.date}
                        </time>
                        <span className={styles.pill}>{entry.version}</span>
                      </div>
                      <p className={styles.muted}>{korean ? entry.ko : entry.en}</p>
                    </li>
                  ))}
                </ol>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
