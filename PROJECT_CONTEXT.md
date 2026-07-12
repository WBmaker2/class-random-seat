# PROJECT_CONTEXT

## Product and release

`class-random-seat` is a local-first classroom web app for saved seat plans, random student selection, and a classroom timer. The current release is **v1.1.0** (`package.json` is the version source; `src/lib/version.ts` displays it). Development began on `2026-03-17`; the latest improvement date is `2026-07-12`.

Primary working path: `/Users/kimhongnyeon/Dev/codex/class-random-seat/.worktrees/project-improvements`
Repository: `https://github.com/WBmaker2/class-random-seat.git`
Production: `https://class-random-seat.vercel.app`

## Data and safety contract

- Primary data lives in browser `localStorage` under `class-random-seat-app-data`; the app remains functional without Google sign-in.
- Persistence is non-throwing. If local save fails, the UI warns the teacher, supports retry, and directs them to export a portable backup rather than applying an unsafe data mutation.
- Portable JSON import/export is strict: malformed or unsupported nested data is rejected before import preview and confirmation. Before JSON or cloud restore, current local data is written as a recovery snapshot. One-shot recovery preserves that snapshot until the primary restore succeeds, then consumes it.
- Google sign-in enables an optional backup only. Firestore uses exactly `users/{uid}/backups/primary`; Rules permit only the authenticated owner. New schema-2 backups use serialized payloads and a 900 KiB UTF-8 preflight limit; legacy schema-1 backups remain readable.
- Permanent student deletion removes the student from the roster and anonymizes matching historical assignments (`studentId`, name, and gender) in every saved seat plan. Random reassignment has one undo level, invalidated by any later seat-plan mutation.
- Do not introduce Firestore class, student, or seat-plan collections. Rules intentionally validate owner access and serialized backup metadata, while strict full-tree payload validation happens in TypeScript before upload/restore.

## User-facing behavior

- Seat plans preserve a layout snapshot, so historical plans retain their original row/pair geometry.
- The timer persists configured minutes (1-99) and calculates remaining time from a wall-clock end timestamp; it refreshes on visibility changes.
- The seat board keeps fixed pair relationships inside each classroom row. On narrow screens, only the board viewport scrolls horizontally; pairs do not wrap. It uses grid semantics, accessible seat labels, visible keyboard focus, and reduced-motion behavior.
- `/manage` is responsive: below 800px its navigation separates classes, students, seat plans, and backup. It includes student search, Korean/English gender-aware bulk paste import, confirmation dialogs, safe delete handling, recovery, and backup tools.
- Both `/` and `/manage` expose `업데이트 내역` / `Update history`. `src/lib/update-history.ts` is the source of truth: append a concise bilingual dated entry for every app change and keep `latestImprovedAt` current.

## Key files

- `src/hooks/use-persisted-app-data.ts`: shared local-first persistence, save errors, retry/flush, and selection derivation
- `src/lib/local-app-data.ts`, `src/lib/portable-backup.ts`: storage boundary, strict portable backup, and recovery snapshot
- `src/lib/firebase/data.ts`, `src/lib/strict-app-data.ts`, `firestore.rules`: optional cloud backup boundary and validation
- `src/lib/manage-app-actions.ts`: deletion anonymization, recovery application, and undo safety
- `src/hooks/use-classroom-timer.ts`: wall-clock persisted timer
- `src/components/shared-app-ui.tsx`, `src/components/dashboard-app.module.css`: accessible fixed-pair seat board
- `src/components/manage-app.tsx`, `src/components/manage/`: responsive teacher workspace
- `src/lib/update-history.ts`: in-app release history

## Development and verification

Use Node.js 24. Firestore Rules tests need Java 21. On macOS, `scripts/run-firestore-rules.mjs` checks `/opt/homebrew/opt/openjdk@21/bin` (Apple Silicon), then `/usr/local/opt/openjdk@21/bin` (Intel); Linux and Windows use their configured Java PATH.

```bash
npm ci
npx playwright install chromium
npm run dev

npm run lint
npm run test:unit
npm run test:rules
npm run build
npm run test:smoke
npm run test:smoke:headed
npm run test:smoke:verify
npm run audit:production
npm run verify
```

`verify` stops on its first failure and runs exactly: lint, unit tests, Firestore Rules tests, build, desktop/mobile Playwright smoke tests, then production dependency audit. `test:smoke` is standalone and builds first; `test:smoke:verify` sets `PLAYWRIGHT_SKIP_BUILD=1` through a cross-platform Node runner after the preceding build.

CI runs for pull requests and pushes to `main`, retains concurrency cancellation, configures Node 24 plus Java 21, installs Chromium with required OS dependencies, and invokes only `npm run verify`. Playwright and emulator debug artifacts upload only after failure.

## Guardrails for future work

- Keep Google/Firebase optional and preserve legacy local/cloud data through explicit migration and strict validation.
- Keep destructive mutations immediately persisted; if persistence fails, do not update UI as though the data were saved.
- Preserve historical seat-plan layout snapshots and anonymization semantics.
- Maintain visible `:focus-visible` states and `prefers-reduced-motion` behavior for interactive UI changes.
- Do not stage `.superpowers/`, `test-results/`, or unrelated untracked planning files.
