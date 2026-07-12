# Class Random Seat

`class-random-seat` is a local-first classroom seat-board, random-picker, and timer app. It works without an account; Google sign-in is optional and only enables a private cloud backup.

## What is protected

- **Local-first persistence:** browser storage is the primary store. Failed saves show a warning with retry and JSON-export guidance instead of crashing or silently discarding the change.
- **Portable recovery:** export produces portable JSON. Imports are strictly validated before preview/confirmation, and a one-shot recovery snapshot is saved before applying an import or cloud restore. The snapshot is consumed only after the primary restore succeeds.
- **Optional cloud backup:** Firestore stores one owner-only serialized backup at `users/{uid}/backups/primary`. Legacy schema-1 backups remain readable; new uploads are schema 2 and are rejected before upload when their UTF-8 payload exceeds 900 KiB.
- **Permanent deletion:** deleting a student removes the roster record and anonymizes every historical seat assignment for that student. Seat-plan undo is one level only and is invalidated by another seat-plan mutation.
- **Classroom tools:** timer duration is persisted and countdowns use wall-clock time, so returning to a backgrounded tab remains accurate. The fixed-pair seat board scrolls horizontally on narrow screens instead of wrapping pairs, with keyboard, screen-reader, focus-visible, and reduced-motion support.
- **Responsive management:** mobile navigation separates classes, students, seat plans, and backup. Student search, bulk paste import, confirmed destructive actions, and safe recovery controls are available from the management page.
- **Update history:** the shared `업데이트 내역` / `Update history` button displays development and improvement dates. Every app change must append one concise dated bilingual entry in `src/lib/update-history.ts` and update `latestImprovedAt` when appropriate.

## Setup

Requirements: Node.js 24, Java 21 (needed by the local Firestore emulator), and Chromium for Playwright smoke tests.

```bash
npm ci
npx playwright install chromium
npm run dev
```

On macOS, `npm run test:rules` checks Homebrew OpenJDK 21 at `/opt/homebrew/opt/openjdk@21/bin` (Apple Silicon) first, then `/usr/local/opt/openjdk@21/bin` (Intel). Linux and Windows use their existing Java 21 PATH; CI receives Java 21 through GitHub Actions.

To enable optional cloud backup, copy `.env.example` to `.env.local`, configure the Firebase web app values, enable Google sign-in, and deploy [firestore.rules](./firestore.rules). No Firestore class, student, or seat-plan collections are used.

## Verification

Focused commands:

```bash
npm run lint
npm run test:unit
npm run test:rules
npm run build
npm run test:smoke
npm run test:smoke:headed
npm run test:smoke:verify
npm run audit:production
```

`npm run test:smoke` builds and starts the app when run by itself. `npm run test:smoke:verify` is the cross-platform canonical smoke runner; it reuses the preceding build. The full command stops at the first failure in this exact order:

```text
lint -> unit -> Firestore Rules -> build -> desktop/mobile smoke -> production audit
```

```bash
npm run verify
```

## Architecture

- Next.js App Router, React 19, TypeScript, and CSS Modules
- Browser `localStorage` for primary app data
- Firebase Authentication and Cloud Firestore only for optional owner-only backup/restore
- Vitest, Firestore Emulator Rules tests, Playwright desktop/mobile smoke tests, and GitHub Actions verification
