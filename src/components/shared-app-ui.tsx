"use client";

import type { CSSProperties } from "react";
import clsx from "clsx";
import styles from "@/components/dashboard-app.module.css";
import { buildSeatPositions } from "@/lib/layout";
import { Language, SeatAssignment, SeatPlanRecord, SeatPosition } from "@/lib/types";

export function LanguageSwitch({
  language,
  onChange,
  labels,
}: {
  language: Language;
  onChange: (language: Language) => void;
  labels: { language: string; korean: string; english: string };
}) {
  return (
    <div className={styles.card}>
      <div className={styles.cardInner}>
        <div className={styles.field}>
          <span className={styles.label}>{labels.language}</span>
          <div className={styles.toggleGroup}>
            {([
              ["ko", labels.korean],
              ["en", labels.english],
            ] as [Language, string][]).map(([value, label]) => (
              <button
                key={value}
                className={clsx(styles.chipButton, language === value && styles.chipButtonActive)}
                aria-pressed={language === value}
                onClick={() => onChange(value)}
                type="button"
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function SeatGrid({
  layout,
  seats,
  emptyLabel,
  getSeatAriaLabel,
  onSeatClick,
  selectedSeatIds,
}: {
  layout: { rows: number; pairsPerRow: number };
  seats?: SeatPlanRecord["seats"];
  emptyLabel: string;
  getSeatAriaLabel?: (args: {
    position: SeatPosition;
    assigned: SeatAssignment | undefined;
    isSelected: boolean;
    emptyLabel: string;
  }) => string;
  onSeatClick?: (seatId: string) => void;
  selectedSeatIds?: string[];
}) {
  const positions = buildSeatPositions(layout);
  const pairTrackMinWidth = (layout.pairsPerRow * 180) + (Math.max(0, layout.pairsPerRow - 1) * 12);
  const boardStyle: CSSProperties & {
    "--pairs-per-row": number;
    "--seat-row-min-width": string;
  } = {
    "--pairs-per-row": layout.pairsPerRow,
    "--seat-row-min-width": `${pairTrackMinWidth}px`,
  };

  return (
    <div
      className={styles.seatBoardViewport}
      aria-label="Seat board"
      data-testid="seat-board"
      role="grid"
    >
      <div className={styles.seatBoard} style={boardStyle}>
        {Array.from({ length: layout.rows }, (_, index) => index + 1).map((row) => {
          const rowPositions = positions.filter((position) => position.row === row);

          return (
            <div
              aria-label={`Row ${row}`}
              className={styles.layoutRow}
              data-testid={`seat-row-${row}`}
              key={row}
              role="row"
            >
              <div aria-label={`Row ${row}`} className={styles.rowBadge} role="rowheader">
                {row}
              </div>
              <div className={styles.pairTrack} data-testid="seat-pair-track">
                {Array.from({ length: layout.pairsPerRow }, (_, pairIndex) => pairIndex + 1).map(
                  (pair) => {
                    const pairSeats = rowPositions.filter((position) => position.pair === pair);

                    return (
                      <div className={styles.pair} data-seat-pair={`${row}-${pair}`} key={`${row}-${pair}`}>
                        {pairSeats.map((position) => {
                          const assigned = seats?.find((seat) => seat.seatId === position.seatId);
                          const isClickable = Boolean(assigned?.studentId && onSeatClick);
                          const isSelected =
                            isClickable && (selectedSeatIds?.includes(position.seatId) ?? false);

                          const seatClassName = clsx(
                            styles.seat,
                            isClickable && styles.seatSelectable,
                            isSelected && styles.seatSelected,
                          );
                          const ariaLabel = getSeatAriaLabel
                            ? getSeatAriaLabel({
                                position,
                                assigned,
                                isSelected,
                                emptyLabel,
                              })
                            : `Row ${position.row}, pair ${position.pair}, ${position.side}, ${
                                assigned?.studentName ?? emptyLabel
                              }`;

                          const content = (
                            <>
                              <span
                                className={styles.seatName}
                                data-seat-name={position.seatId}
                                title={assigned?.studentName ?? emptyLabel}
                              >
                                {assigned?.studentName ?? emptyLabel}
                              </span>
                              <span
                                className={clsx(
                                  styles.seatMeta,
                                  !assigned?.studentName && styles.seatEmpty,
                                )}
                              >
                                {position.side === "left" ? "L" : "R"}
                              </span>
                            </>
                          );

                          return (
                            <div
                              {...(!isClickable ? { "aria-label": ariaLabel } : {})}
                              className={styles.seatGridCell}
                              data-seat-id={position.seatId}
                              key={position.seatId}
                              role="gridcell"
                            >
                              {isClickable ? (
                                <button
                                  aria-label={ariaLabel}
                                  aria-pressed={isSelected}
                                  className={clsx(seatClassName, styles.seatButton)}
                                  data-seat-button-id={position.seatId}
                                  onClick={() => onSeatClick?.(position.seatId)}
                                  type="button"
                                >
                                  {content}
                                </button>
                              ) : (
                                <div className={seatClassName}>{content}</div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    );
                  },
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className={styles.statCard}>
      <div className={styles.statLabel}>{label}</div>
      <div className={styles.statValue}>{value}</div>
    </div>
  );
}
