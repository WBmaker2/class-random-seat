"use client";

import { FormEvent, useState } from "react";
import clsx from "clsx";
import styles from "@/components/dashboard-app.module.css";
import { ClassroomTimer, normalizeClassroomTimerMinutes } from "@/hooks/use-classroom-timer";
import { Translation } from "@/lib/i18n";

function formatTimer(seconds: number) {
  const minutes = Math.floor(seconds / 60)
    .toString()
    .padStart(2, "0");
  const remainingSeconds = (seconds % 60).toString().padStart(2, "0");

  return `${minutes}:${remainingSeconds}`;
}

type TimerSectionProps = {
  onStart: () => Promise<unknown>;
  t: Translation;
  timer: ClassroomTimer;
};

export function TimerSection({ onStart, t, timer }: TimerSectionProps) {
  const [minutesInput, setMinutesInput] = useState(() => timer.minutes.toString());
  const [editingMinutes, setEditingMinutes] = useState(false);

  const commitMinutes = (value = minutesInput) => {
    timer.setMinutes(normalizeClassroomTimerMinutes(Number(value)));
    setEditingMinutes(false);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const durationInput = event.currentTarget.elements.namedItem("timer-minutes");
    commitMinutes(durationInput instanceof HTMLInputElement ? durationInput.value : minutesInput);
  };

  return (
    <section className={clsx(styles.card, styles.cardInner)}>
      <div className={styles.cardHeader}>
        <div>
          <h2 className={styles.cardTitle}>{t("timer")}</h2>
          <p className={styles.muted}>{timer.done ? t("timerDone") : t("ready")}</p>
        </div>
        <span className={styles.pill}>{formatTimer(timer.remainingSeconds)}</span>
      </div>
      <form className={styles.fieldGrid} noValidate onSubmit={handleSubmit}>
        <div className={clsx(styles.timerValue, timer.done && styles.timerDone)}>
          {formatTimer(timer.remainingSeconds)}
        </div>
        <div className={styles.quickButtons}>
          {[1, 3, 5, 10, 15].map((minute) => (
            <button
              key={minute}
              className={clsx(styles.chipButton, timer.minutes === minute && styles.chipButtonActive)}
              aria-pressed={timer.minutes === minute}
              onClick={() => timer.setMinutes(minute)}
              type="button"
            >
              {minute} {t("minutes")}
            </button>
          ))}
        </div>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="custom-minutes-home">
            {t("minutes")}
          </label>
          <input
            className={styles.input}
            id="custom-minutes-home"
            name="timer-minutes"
            min={1}
            max={99}
            step={1}
            onBlur={(event) => commitMinutes(event.currentTarget.value)}
            onChange={(event) => {
              setEditingMinutes(true);
              setMinutesInput(event.target.value);
            }}
            type="number"
            value={editingMinutes ? minutesInput : timer.minutes.toString()}
          />
        </div>
        <div className={styles.inlineActions}>
          <button
            className={styles.button}
            onClick={() => {
              void onStart().then(() => timer.start());
            }}
            type="button"
          >
            {t("start")}
          </button>
          <button
            className={styles.ghostButton}
            disabled={!timer.running}
            onClick={timer.pause}
            type="button"
          >
            {t("pause")}
          </button>
          <button className={styles.ghostButton} onClick={timer.reset} type="button">
            {t("reset")}
          </button>
        </div>
      </form>
    </section>
  );
}
