"use client";

import { RefObject, useEffect, useEffectEvent, useRef } from "react";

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

type ModalEnvironmentOptions = {
  initialFocusRef?: RefObject<HTMLElement | null>;
  onClose: () => void;
  open: boolean;
  dialogRef: RefObject<HTMLElement | null>;
};

export function useModalEnvironment({
  dialogRef,
  initialFocusRef,
  onClose,
  open,
}: ModalEnvironmentOptions) {
  const onCloseEvent = useEffectEvent(onClose);
  const focusRestoreTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!open) {
      return undefined;
    }

    const dialog = dialogRef.current;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const main = document.querySelector<HTMLElement>("main");
    const bodyOverflow = document.body.style.overflow;
    const mainInert = main?.inert ?? false;

    document.body.style.overflow = "hidden";
    if (main) {
      main.inert = true;
    }

    const focusTimer = window.setTimeout(() => {
      (initialFocusRef?.current ?? getFocusableElements(dialog)[0])?.focus();
    }, 0);
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseEvent();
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
      document.body.style.overflow = bodyOverflow;
      if (main) {
        main.inert = mainInert;
      }
      if (previousFocus?.isConnected) {
        focusRestoreTimerRef.current = window.setTimeout(() => previousFocus.focus(), 0);
      }
    };
  }, [dialogRef, initialFocusRef, open]);

}
