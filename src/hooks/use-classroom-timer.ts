"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";

const MIN_MINUTES = 1;
const MAX_MINUTES = 99;

export type ClassroomTimer = {
  minutes: number;
  remainingSeconds: number;
  running: boolean;
  done: boolean;
  /** Changing the duration resets the timer and pauses an active countdown. */
  setMinutes: (minutes: number) => void;
  start: () => void;
  pause: () => void;
  reset: () => void;
};

type UseClassroomTimerOptions = {
  initialMinutes: number;
  onMinutesChange?: (minutes: number) => void;
  onComplete?: () => void;
};

export function normalizeClassroomTimerMinutes(minutes: number) {
  if (!Number.isFinite(minutes)) {
    return MIN_MINUTES;
  }

  return Math.min(MAX_MINUTES, Math.max(MIN_MINUTES, Math.round(minutes)));
}

function remainingFrom(endAt: number) {
  return Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
}

export function useClassroomTimer({
  initialMinutes,
  onMinutesChange,
  onComplete,
}: UseClassroomTimerOptions): ClassroomTimer {
  const initialDuration = normalizeClassroomTimerMinutes(initialMinutes);
  const [minutes, setMinutesState] = useState(initialDuration);
  const [remainingSeconds, setRemainingSeconds] = useState(initialDuration * 60);
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(false);
  const minutesRef = useRef(initialDuration);
  const remainingSecondsRef = useRef(initialDuration * 60);
  const endAtRef = useRef<number | null>(null);
  const completionNotifiedRef = useRef(false);
  const configuredMinutesRef = useRef(initialDuration);
  const onMinutesChangeRef = useRef(onMinutesChange);
  const onCompleteRef = useRef(onComplete);

  useEffect(() => {
    onMinutesChangeRef.current = onMinutesChange;
  }, [onMinutesChange]);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    const nextMinutes = normalizeClassroomTimerMinutes(initialMinutes);

    if (configuredMinutesRef.current === nextMinutes) {
      return;
    }

    configuredMinutesRef.current = nextMinutes;

    if (minutesRef.current === nextMinutes) {
      return;
    }

    minutesRef.current = nextMinutes;
    remainingSecondsRef.current = nextMinutes * 60;
    endAtRef.current = null;
    completionNotifiedRef.current = false;
    setMinutesState(nextMinutes);
    setRemainingSeconds(nextMinutes * 60);
    setRunning(false);
    setDone(false);
  }, [initialMinutes]);

  const updateRemainingSeconds = (nextRemainingSeconds: number) => {
    remainingSecondsRef.current = nextRemainingSeconds;
    setRemainingSeconds((current) =>
      current === nextRemainingSeconds ? current : nextRemainingSeconds,
    );
  };

  const finish = () => {
    endAtRef.current = null;
    updateRemainingSeconds(0);
    setRunning(false);
    setDone(true);

    if (!completionNotifiedRef.current) {
      completionNotifiedRef.current = true;
      onCompleteRef.current?.();
    }
  };

  const reconcile = useEffectEvent(() => {
    const endAt = endAtRef.current;

    if (endAt === null) {
      return;
    }

    const nextRemainingSeconds = remainingFrom(endAt);

    if (nextRemainingSeconds === 0) {
      finish();
      return;
    }

    updateRemainingSeconds(nextRemainingSeconds);
  });

  useEffect(() => {
    if (!running) {
      return undefined;
    }

    const interval = window.setInterval(() => {
      reconcile();
    }, 1000);

    return () => {
      window.clearInterval(interval);
    };
  }, [running]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      reconcile();
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  const setMinutes = (nextMinutes: number) => {
    const clampedMinutes = normalizeClassroomTimerMinutes(nextMinutes);
    const nextRemainingSeconds = clampedMinutes * 60;

    minutesRef.current = clampedMinutes;
    endAtRef.current = null;
    completionNotifiedRef.current = false;
    setMinutesState(clampedMinutes);
    updateRemainingSeconds(nextRemainingSeconds);
    setRunning(false);
    setDone(false);
    onMinutesChangeRef.current?.(clampedMinutes);
  };

  const start = () => {
    if (endAtRef.current !== null) {
      return;
    }

    const nextRemainingSeconds =
      remainingSecondsRef.current === 0 ? minutesRef.current * 60 : remainingSecondsRef.current;

    completionNotifiedRef.current = false;
    endAtRef.current = Date.now() + nextRemainingSeconds * 1000;
    updateRemainingSeconds(nextRemainingSeconds);
    setDone(false);
    setRunning(true);
  };

  const pause = () => {
    const endAt = endAtRef.current;

    if (endAt === null) {
      return;
    }

    const nextRemainingSeconds = remainingFrom(endAt);

    if (nextRemainingSeconds === 0) {
      finish();
      return;
    }

    endAtRef.current = null;
    updateRemainingSeconds(nextRemainingSeconds);
    setRunning(false);
  };

  const reset = () => {
    const nextRemainingSeconds = minutesRef.current * 60;

    endAtRef.current = null;
    completionNotifiedRef.current = false;
    updateRemainingSeconds(nextRemainingSeconds);
    setRunning(false);
    setDone(false);
  };

  return {
    minutes,
    remainingSeconds,
    running,
    done,
    setMinutes,
    start,
    pause,
    reset,
  };
}
