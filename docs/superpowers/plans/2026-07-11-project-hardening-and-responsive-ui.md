# Project Hardening and Responsive UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bring the deployed classroom app, repository mainline, data lifecycle, timer, responsive UI, accessibility, and verification pipeline to a production-ready state without breaking existing local or cloud data.

**Architecture:** Continue from `codex/project-improvements` in the existing isolated worktree. Introduce focused persistence, timer, seat-grid, and management feature modules while keeping `HomeApp` and `ManageApp` as composition roots. Preserve legacy version-1 local and cloud data through explicit normalization and migration, then integrate the reviewed branch into `main` only through the finishing workflow.

**Tech Stack:** Next.js App Router, React 19, TypeScript, CSS Modules, Firebase Auth/Firestore, Vitest, Playwright, Firebase Emulator.

## Global Constraints

- The app remains local-first; Google sign-in and Firebase backup remain optional.
- Existing version-1 local data and cloud backups must restore without losing classes, students, seat plans, or language preferences.
- Student names are personal data: a confirmed permanent delete must remove the student from the roster and anonymize that student in every saved seat plan for the class.
- Mobile seat boards must preserve each classroom row and pair relationship; pairs may not wrap onto a second visual line within the same classroom row.
- All interactive controls must have a visible `:focus-visible` state and motion must honor `prefers-reduced-motion: reduce`.
- No high or critical production dependency advisories may remain in `npm audit --omit=dev`.
- CI and Vercel use Node.js 24.
- Use TDD for every behavior change: record RED and GREEN evidence in each task report.
- Do not add the pre-existing untracked `docs/` contents or `test-results/`; only add files explicitly named by this plan.
- Do not merge into `main`, delete a branch, or remove the worktree until the finishing workflow presents its integration options.

---

### Task 1: Secure Dependency and Release Baseline

**Files:**
- Modify: `package.json`
- Modify: `package-lock.json`
- Create: `.nvmrc`
- Modify: `.github/workflows/ci.yml`
- Modify: `next.config.ts`
- Test: `package-lock.json` through build and audit commands

**Interfaces:**
- Produces: Node 24 runtime contract, patched production dependency graph, single-run CI workflow with cancellation.
- Consumes: Existing `npm run verify` command.

- [x] **Step 1: Capture the failing security baseline**

Run:

```bash
npm audit --omit=dev
```

Expected: non-zero exit with at least one high or critical production advisory.

- [x] **Step 2: Upgrade the runtime dependency set**

Update direct dependencies to mutually compatible current stable releases that remove all high and critical production advisories. Start with these registry-verified targets and adjust only when peer requirements demand it:

```json
{
  "engines": { "node": "24.x" },
  "dependencies": {
    "firebase": "^12.16.0",
    "next": "^16.2.10",
    "react": "^19.2.7",
    "react-dom": "^19.2.7"
  },
  "devDependencies": {
    "eslint-config-next": "^16.2.10"
  }
}
```

Write `24` to `.nvmrc`, regenerate `package-lock.json` with `npm install`, and fix only migration errors required by the new versions.

- [x] **Step 3: Align CI and local build tracing**

Set `actions/setup-node` to Node 24. Restrict push verification to `main`, keep `pull_request`, and add:

```yaml
concurrency:
  group: verify-${{ github.workflow }}-${{ github.ref }}
  cancel-in-progress: true
```

Add an audit step after install:

```yaml
- name: Audit production dependencies
  run: npm audit --omit=dev --audit-level=high
```

Set `outputFileTracingRoot` in `next.config.ts` to the project directory so linked worktree builds do not infer the parent lockfile.

- [x] **Step 4: Verify the dependency baseline**

Run:

```bash
npm audit --omit=dev
npm run lint
npm run test:unit
npm run build
```

Expected: audit has no high or critical findings; all commands exit 0 with no build-root warning.

- [x] **Step 5: Commit**

```bash
git add package.json package-lock.json .nvmrc .github/workflows/ci.yml next.config.ts
git commit -m "chore: secure runtime and release baseline"
```

### Task 2: Resilient Local Persistence and Portable Backups

**Files:**
- Modify: `src/lib/types.ts`
- Modify: `src/lib/app-data.ts`
- Modify: `src/lib/app-data.test.ts`
- Modify: `src/lib/local-app-data.ts`
- Create: `src/lib/local-app-data.test.ts`
- Modify: `src/hooks/use-persisted-app-data.ts`
- Modify: `src/hooks/use-persisted-app-data.test.tsx`
- Create: `src/lib/portable-backup.ts`
- Create: `src/lib/portable-backup.test.ts`

**Interfaces:**
- Produces: `PersistenceResult`, `saveLocalAppData()`, `createPortableBackup()`, `parsePortableBackup()`, `LOCAL_RECOVERY_DATA_KEY`, and hook fields `persistenceError`, `clearPersistenceError`, `flushPersistence`.
- Consumes: Existing `normalizeAppData()` and cloud envelope shape.

- [x] **Step 1: Write failing migration and storage-error tests**

Add tests proving:

```ts
expect(normalizeAppData(versionOneData, "ko").version).toBe(2);
expect(normalizeAppData(versionOneData, "ko").preferences.timerMinutes).toBe(5);
expect(saveLocalAppData(data, throwingStorage)).toEqual({
  ok: false,
  code: "storage-unavailable",
});
```

Also test that a quota exception returns `code: "quota-exceeded"` rather than throwing.

Run the focused tests and confirm RED because version 2, injectable storage, and result types do not exist.

- [x] **Step 2: Add explicit version-1 to version-2 normalization**

Use these contracts:

```ts
export type PersistenceErrorCode = "quota-exceeded" | "storage-unavailable";
export type PersistenceResult =
  | { ok: true; bytes: number }
  | { ok: false; code: PersistenceErrorCode };

export interface AppPreferences {
  language: Language;
  recentClassId?: string;
  lastBackupAt?: string;
  lastRestoreAt?: string;
  timerMinutes: number;
}
```

Set current app-data version to `2`, clamp `timerMinutes` to integer `1..99`, and default legacy data to `5`.

- [x] **Step 3: Make persistence non-throwing and observable**

Implement:

```ts
export function saveLocalAppData(
  data: LocalAppData,
  storage: Pick<Storage, "setItem"> = window.localStorage,
): PersistenceResult;
```

Serialize once, calculate UTF-8 bytes, catch quota and storage access errors, and return a result. Update `usePersistedAppData` to debounce writes by 200ms, flush on `pagehide`, expose the last persistence error, and never crash render effects.

- [x] **Step 4: Add portable JSON backup helpers**

Implement:

```ts
export interface PortableBackup {
  schemaVersion: 1;
  savedAt: string;
  appData: LocalAppData;
}

export function createPortableBackup(appData: LocalAppData, savedAt?: string): PortableBackup;
export function parsePortableBackup(raw: string, fallbackLanguage: Language): PortableBackup;
```

Reject malformed JSON and unsupported envelope schemas with typed errors. Accept legacy raw `LocalAppData` and normalize it to version 2.

- [x] **Step 5: Verify focused and full unit suites**

Run:

```bash
npm run test:unit -- src/lib/app-data.test.ts src/lib/local-app-data.test.ts src/lib/portable-backup.test.ts src/hooks/use-persisted-app-data.test.tsx
npm run test:unit
```

Expected: all tests pass with RED/GREEN evidence recorded.

- [x] **Step 6: Commit**

```bash
git add src/lib/types.ts src/lib/app-data.ts src/lib/app-data.test.ts src/lib/local-app-data.ts src/lib/local-app-data.test.ts src/hooks/use-persisted-app-data.ts src/hooks/use-persisted-app-data.test.tsx src/lib/portable-backup.ts src/lib/portable-backup.test.ts
git commit -m "feat: make local persistence resilient"
```

### Task 3: Safe Data Lifecycle and Backup-Only Firebase Boundary

**Files:**
- Modify: `src/lib/manage-app-actions.ts`
- Modify: `src/lib/manage-app-actions.test.ts`
- Modify: `src/lib/firebase/data.ts`
- Modify: `src/lib/app-data.test.ts`
- Modify: `firestore.rules`
- Create: `tests/firestore/backup-rules.test.ts`
- Modify: `firebase.json`
- Modify: `package.json`
- Modify: `package-lock.json`

**Interfaces:**
- Produces: `removeStudentPermanently()`, `removeClassroom()`, `removeSeatPlan()`, `createRecoverySnapshot()`, `restoreRecoverySnapshot()`, and backup-size guard.
- Consumes: Task 2 version-2 data normalization and portable backup helpers.

- [x] **Step 1: Write failing lifecycle tests**

Add tests proving permanent student deletion anonymizes every matching assignment:

```ts
const result = removeStudentPermanently(appData, "class-a", "student-a");
expect(result.studentsByClass["class-a"]).not.toContainEqual(expect.objectContaining({ id: "student-a" }));
expect(result.seatPlansByClass["class-a"][0].seats[0]).toMatchObject({
  studentId: null,
  studentName: null,
  gender: null,
});
```

Test class deletion removes all class-owned maps and selects a valid fallback. Test seat-plan deletion updates `lastViewedSeatPlanId`. Test restoring a cloud/import backup first writes current data to `LOCAL_RECOVERY_DATA_KEY`.

- [x] **Step 2: Implement lifecycle utilities**

Use immutable helpers with these signatures:

```ts
export function removeStudentPermanently(data: LocalAppData, classId: string, studentId: string): LocalAppData;
export function removeClassroom(data: LocalAppData, classId: string): LocalAppData;
export function removeSeatPlan(data: LocalAppData, classId: string, seatPlanId: string): LocalAppData;
export function createRecoverySnapshot(data: LocalAppData): PersistenceResult;
export function restoreRecoverySnapshot(language: Language): LocalAppData | null;
```

- [x] **Step 3: Reduce Firebase to the documented backup-only surface**

Remove unused profile/class/student/seat-plan subscriptions and CRUD functions from `src/lib/firebase/data.ts`. Keep only cloud backup upload/download and shared normalization. Before upload, reject serialized backups above `900 * 1024` bytes with `CloudBackupTooLargeError`.

- [x] **Step 4: Simplify and test Firestore rules**

Rules must permit only authenticated owners to read/write:

```text
users/{uid}/backups/primary
```

Allow app-data versions `1` and `2`, allow optional `timerMinutes`, reject unsupported schema versions and non-owner access, and remove unused nested class/student/seat-plan write routes.

Add `@firebase/rules-unit-testing` and a `test:rules` script. Emulator tests must cover owner read/write, foreign-user denial, malformed envelope denial, unsupported version denial, and valid legacy backup acceptance.

- [x] **Step 5: Verify lifecycle and rules**

Run:

```bash
npm run test:unit -- src/lib/manage-app-actions.test.ts src/lib/app-data.test.ts
npm run test:rules
```

Expected: all focused tests and all rules cases pass.

- [x] **Step 6: Commit**

```bash
git add src/lib/manage-app-actions.ts src/lib/manage-app-actions.test.ts src/lib/firebase/data.ts src/lib/app-data.test.ts firestore.rules tests/firestore/backup-rules.test.ts firebase.json package.json package-lock.json
git commit -m "feat: harden data lifecycle and backup rules"
```

### Task 4: Accurate Persistent Timer and Home Feature Decomposition

**Files:**
- Create: `src/hooks/use-classroom-timer.ts`
- Create: `src/hooks/use-classroom-timer.test.tsx`
- Create: `src/components/home/seat-plan-section.tsx`
- Create: `src/components/home/random-picker-section.tsx`
- Create: `src/components/home/timer-section.tsx`
- Modify: `src/components/home-app.tsx`
- Modify: `src/lib/i18n.ts`

**Interfaces:**
- Produces: `useClassroomTimer({ initialMinutes, onMinutesChange, onComplete })` and focused home section components.
- Consumes: Task 2 persisted `timerMinutes` preference.

- [x] **Step 1: Write failing wall-clock timer tests**

With fake timers, test:

```ts
expect(result.current.remainingSeconds).toBe(300);
act(() => result.current.start());
vi.setSystemTime(new Date("2026-07-11T12:02:05Z"));
act(() => vi.advanceTimersByTime(1000));
expect(result.current.remainingSeconds).toBe(174);
```

Also cover pause/resume, completion firing once, start at zero resetting to configured minutes, and minutes persistence callback.

- [x] **Step 2: Implement the timer hook using an end timestamp**

The public interface is:

```ts
type ClassroomTimer = {
  minutes: number;
  remainingSeconds: number;
  running: boolean;
  done: boolean;
  setMinutes(minutes: number): void;
  start(): void;
  pause(): void;
  reset(): void;
};
```

Each tick computes remaining time from `endAt - Date.now()` rather than decrementing state. Listen to `visibilitychange` to refresh immediately after returning to the tab.

- [x] **Step 3: Extract home sections without changing behavior**

Move seat-plan rendering, random-picker rendering, and timer controls into the three named components. Keep stateful picker logic in `HomeApp` for this task; pass typed props. Replace inline timer state/effect with `useClassroomTimer` and update `appData.preferences.timerMinutes` through the hook callback.

- [x] **Step 4: Correct timer copy and input behavior**

Keep the local-mode copy because timer minutes are now persisted. Allow the number field to be temporarily empty while editing, clamp only on blur/submit, and disable pause when not running.

- [x] **Step 5: Verify**

Run:

```bash
npm run test:unit -- src/hooks/use-classroom-timer.test.tsx
npm run test:unit
npm run lint
```

Expected: timer tests and full unit suite pass with no warnings.

- [x] **Step 6: Commit**

```bash
git add src/hooks/use-classroom-timer.ts src/hooks/use-classroom-timer.test.tsx src/components/home src/components/home-app.tsx src/lib/i18n.ts
git commit -m "feat: make classroom timer accurate and persistent"
```

### Task 5: Responsive Seat Board and Accessibility Foundation

**Files:**
- Modify: `src/components/shared-app-ui.tsx`
- Modify: `src/components/dashboard-app.module.css`
- Modify: `src/app/globals.css`
- Modify: `tests/smoke/app.spec.ts`
- Modify: `playwright.config.ts`

**Interfaces:**
- Produces: semantic `SeatGrid` with fixed row/pair geometry, horizontal mobile board viewport, visible focus treatment, reduced-motion behavior, and desktop/mobile smoke coverage.
- Consumes: Existing `SeatGrid` props without breaking callers.

- [x] **Step 1: Write a failing mobile seat-geometry test**

Seed a four-row, three-pair classroom at a `390x844` viewport. Assert all six seats in row 1 share one visual row group, the board viewport scrolls horizontally instead of wrapping pairs, and each student name uses horizontal text flow.

Add a keyboard test that focuses a selectable seat and expects a non-transparent focus outline or focus box-shadow.

- [x] **Step 2: Preserve classroom geometry**

Render seat rows inside a labeled board viewport. Set `--pairs-per-row` from `layout.pairsPerRow`, use:

```css
.pairTrack {
  grid-template-columns: repeat(var(--pairs-per-row), minmax(180px, 1fr));
}

.seatBoardViewport {
  overflow-x: auto;
  overscroll-behavior-inline: contain;
}
```

Do not allow auto-fit wrapping. Keep names horizontal with controlled ellipsis and a full accessible label.

- [x] **Step 3: Fix keyboard, contrast, semantics, and motion**

Add `:focus-visible` styles to every button family and selectable seat. Darken primary/seat gradients so normal white text reaches at least `4.5:1`. Add `role="grid"`, row labels, and meaningful labels for non-clickable seats. Add a reduced-motion media query that disables transforms and picker animations.

- [x] **Step 4: Add mobile Playwright project**

Add a `mobile-chromium` project with a `390x844` viewport. Keep desktop coverage and make mobile geometry/accessibility checks run in CI.

- [x] **Step 5: Verify**

Run:

```bash
npm run lint
PLAYWRIGHT_SKIP_BUILD=1 npm run test:smoke
```

Expected: desktop and mobile projects pass; no horizontal document overflow; seat board itself scrolls when needed.

- [x] **Step 6: Commit**

```bash
git add src/components/shared-app-ui.tsx src/components/dashboard-app.module.css src/app/globals.css tests/smoke/app.spec.ts playwright.config.ts
git commit -m "fix: preserve seat layout on mobile"
```

### Task 6: Teacher Management Workspace Redesign and Safe Actions

**Files:**
- Create: `src/components/manage/manage-section-nav.tsx`
- Create: `src/components/manage/class-panel.tsx`
- Create: `src/components/manage/student-panel.tsx`
- Create: `src/components/manage/seat-plan-panel.tsx`
- Create: `src/components/manage/backup-panel.tsx`
- Create: `src/components/manage/manage-dialogs.tsx`
- Create: `src/components/update-history.tsx`
- Create: `src/lib/update-history.ts`
- Create: `src/lib/student-import.ts`
- Create: `src/lib/student-import.test.ts`
- Modify: `src/components/manage-app.tsx`
- Modify: `src/components/dashboard-app.module.css`
- Modify: `src/lib/i18n.ts`
- Modify: `tests/smoke/app.spec.ts`

**Interfaces:**
- Produces: mobile management tabs, compact searchable student list, bulk student paste import, class/seat-plan deletion, portable export/import controls, recovery restore, one-level seat-plan undo, and an accessible in-app update history.
- Consumes: Task 2 persistence/import APIs, Task 3 lifecycle APIs, Task 5 `SeatGrid`.

- [x] **Step 1: Write failing import and management-flow tests**

`parseStudentImport()` accepts one student per line in these forms:

```text
김민준,남
이서연,여
Alex,male
Jamie,female
```

It trims names, rejects blank names and unknown gender tokens, and returns row-level errors without importing invalid rows.

Add Playwright tests for mobile section navigation, class deletion confirmation, seat-plan deletion fallback, JSON export download, JSON import confirmation, and undo after random reassignment.

- [x] **Step 2: Implement focused management panels**

Keep `ManageApp` as the state/action composition root. Extract the six named components with typed props. On screens below `800px`, show one active section at a time: `classes`, `students`, `seatPlans`, or `backup`. On desktop, show the class/student rail with a bounded internal student scroll and the seat-plan workspace beside it; do not let student count create blank right-column page height.

- [x] **Step 3: Add student search and bulk import**

Use `parseStudentImport(input: string): { valid: StudentDraft[]; errors: ImportRowError[] }`. Prevent duplicate IDs, allow duplicate names with a visible warning, and add valid rows in one state update.

- [x] **Step 4: Add safe lifecycle controls**

Add confirmed class deletion and seat-plan deletion using Task 3 helpers. Permanent student deletion copy must state that saved seat plans are anonymized. Before cloud or JSON restore, create a recovery snapshot and expose `이전 로컬 데이터 복구` when one exists.

Random reassignment must store the previous seat list in component state and expose a one-level `실행 취소` action until another seat-plan mutation occurs.

- [x] **Step 5: Add portable export/import UI and lower backup hierarchy**

Move cloud backup into the `backup` section. Export downloads `class-random-seat-backup-YYYY-MM-DD.json`. Import reads a selected JSON file, validates with `parsePortableBackup`, shows class/student/seat-plan counts, then applies only after confirmation.

- [x] **Step 6: Add the in-app update history**

Create a shared compact `업데이트 내역` / `Update history` button in an appropriate header utility area on both home and management pages. It opens an accessible dialog containing the original development date, latest improvement date, version/date labels, and concise entries for the production hardening, persistence, data lifecycle, timer, responsive UI, and management improvements delivered by this plan.

Keep the data in `src/lib/update-history.ts` as the single source of truth so every future app change can append a short dated entry. Add Playwright coverage for opening and closing the history on desktop and mobile, keyboard focus restoration, and visible development/improvement dates.

- [x] **Step 7: Tighten visual hierarchy**

Reduce repeated hero storage copy to one sentence and a compact status pill. Keep the seat-plan workspace as the dominant surface. On desktop, render home random picker and timer in a two-column tool grid; on mobile retain stacked sections.

- [x] **Step 8: Verify**

Run:

```bash
npm run test:unit -- src/lib/student-import.test.ts src/lib/manage-app-actions.test.ts
npm run lint
PLAYWRIGHT_SKIP_BUILD=1 npm run test:smoke
```

Expected: import/unit tests and all desktop/mobile management flows pass.

- [x] **Step 9: Commit**

```bash
git add src/components/manage src/components/update-history.tsx src/components/manage-app.tsx src/components/home-app.tsx src/components/dashboard-app.module.css src/lib/update-history.ts src/lib/student-import.ts src/lib/student-import.test.ts src/lib/i18n.ts tests/smoke/app.spec.ts
git commit -m "feat: redesign teacher management workspace"
```

### Task 7: Final Verification, Documentation, and Release Metadata

**Files:**
- Modify: `README.md`
- Modify: `PROJECT_CONTEXT.md`
- Modify: `package.json`
- Modify: `package-lock.json`
- Modify: `.github/workflows/ci.yml`
- Modify: `src/lib/update-history.ts`

**Interfaces:**
- Produces: documented version `1.1.0`, complete verification command, accurate architecture and recovery instructions, and a release-matched in-app history entry.
- Consumes: All prior task interfaces and tests.

- [x] **Step 1: Add final CI gates**

Ensure `npm run verify` executes, in order:

```text
lint -> unit tests -> Firestore rules tests -> build -> desktop/mobile smoke tests -> production audit
```

Keep individual scripts available for focused local runs.

- [x] **Step 2: Update documentation and version**

Set package version to `1.1.0`. Document:

```text
- local-first save failure handling
- JSON export/import and recovery snapshot
- optional cloud backup and 900 KiB preflight limit
- permanent student deletion anonymization
- accurate persisted timer minutes
- responsive seat-board horizontal scrolling
- mobile management navigation
- in-app update-history button, development date, improvement date, and the rule to append a concise dated entry whenever the app changes
- Node 24 and every verification command
```

Remove references to unused Firestore class/student/seat-plan collections.

- [x] **Step 3: Run fresh full verification**

Run:

```bash
npm run verify
```

Expected: every stage exits 0 with pristine output and no high/critical production audit findings.

- [x] **Step 4: Review the complete plan checklist**

Confirm every global constraint and every task acceptance criterion against the final tree. Record any intentional deviation in the task report before commit.

- [x] **Step 5: Commit**

```bash
git add README.md PROJECT_CONTEXT.md package.json package-lock.json .github/workflows/ci.yml src/lib/update-history.ts
git commit -m "docs: prepare version 1.1.0 release"
```
