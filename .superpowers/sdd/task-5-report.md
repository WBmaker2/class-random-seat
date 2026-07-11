# Task 5 Report: Responsive Seat Board and Accessibility Foundation

## Files changed

- `src/components/shared-app-ui.tsx`
  - Added a labeled `role="grid"` board viewport, `role="row"` / `role="rowheader"` / `role="gridcell"` semantics, stable row and pair data attributes, and full labels for each seat.
  - Passed `layout.pairsPerRow` through the typed `--pairs-per-row` CSS custom property.
  - Kept selectable seats as native buttons inside their grid cells and preserved their existing click and pressed-state behavior.
- `src/components/dashboard-app.module.css`
  - Replaced wrapping `auto-fit` seat pairs with a fixed per-row track, placed it inside the board-only horizontal viewport, and kept student names horizontal and ellipsized only when needed.
  - Added visible focus-visible styling for all shared button families and selectable seats, reduced-motion overrides, extra focus-ring clearance, and darker white-text surfaces.
- `src/app/globals.css`
  - Prevented document-level horizontal overflow and added focus-visible treatment for links and form controls.
- `tests/smoke/app.spec.ts`
  - Added isolated local-storage seeding for a four-row, three-pair class and mobile geometry, focus, and reduced-motion coverage.
- `playwright.config.ts`
  - Added the `mobile-chromium` 390x844 project while retaining desktop Chromium.

## TDD evidence

### RED

The new mobile tests were added before production changes. The first sandboxed run could not launch Chromium due to the macOS Mach-port sandbox restriction, so it was rerun with the requested escalation. The escalated RED run failed for the intended missing behavior:

- `getByRole("grid", { name: "Seat board" })` found no seat grid.
- The selectable seat test could not find `[data-seat-id="r1-p1-left"]`.

### GREEN

After the seat board and CSS changes, the targeted mobile run passed both tests:

- Four rows and six first-row seats share one visual row; the board scrolls horizontally while the document does not.
- All 24 seeded names have `white-space: nowrap` and `writing-mode: horizontal-tb`.
- A selectable seat receives a non-transparent visible focus treatment; reduced motion resolves transitions to `0s` and transforms to `none`.

## Verification

All commands used Node `v24.13.1`.

- `npm run lint` - passed with zero warnings.
- `npm run test:unit` - 8 files and 81 tests passed.
- `npm run build` - passed.
- `PLAYWRIGHT_SKIP_BUILD=1 npm run test:smoke` - 6 passed, 2 skipped. The two skips are the mobile-only geometry/focus tests under the desktop project; both run and pass under `mobile-chromium`.

White-text contrast checks: `#0b75ad` 5.05:1, seat gradient `#0d6a99` to `#075073` 5.93:1 to 8.74:1, and celebration gradient `#0c74b5` to `#075081` 5.02:1 to 8.49:1.

## Evidence and risks

No screenshots were captured because all smoke tests passed and Playwright only retains screenshots on failure. Geometry evidence is retained directly in the mobile Playwright assertions using element bounding rectangles, scroll widths, computed name styles, and document scroll width.

The browser needs the approved escalated environment on this macOS host because Chromium cannot register its Mach port inside the filesystem sandbox. No product-runtime risk was observed. The pre-existing untracked plan at `docs/superpowers/plans/2026-04-14-project-improvements.md` was intentionally left untouched.

## Commit

`fix: preserve seat layout on mobile`
