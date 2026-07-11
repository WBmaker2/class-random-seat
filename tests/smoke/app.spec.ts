import { expect, Page, test } from "@playwright/test";

const LOCAL_APP_DATA_KEY = "class-random-seat-app-data";
const SEEDED_CLASS_ID = "mobile-geometry-class";
const SEEDED_SEAT_PLAN_ID = "mobile-geometry-seat-plan";

const homeTitlePattern = /교실 자리 바꾸기 도우미|Classroom Seat Shuffle Hub/;
const manageTitlePattern = /교사용 관리 페이지|Teacher Admin Page/;
const seatPlansPattern = /자리표|Seat plans/;
const randomPickerPattern = /학생 랜덤 뽑기|Random student picker/;
const timerPattern = /타이머|Timer/;
const classesPattern = /학급|Classes/;
const studentsPattern = /학생|Students/;
const englishButtonPattern = /^English$/;
const addClassButtonPattern = /^학급 등록$|^Add class$/;
const saveButtonPattern = /^저장$|^Save$/;
const addStudentButtonPattern = /^학생 등록$|^Add student$/;
const createSeatPlanButtonPattern = /^자리표 만들기$|^Create seat plan$/;
const deleteButtonPattern = /^삭제$|^Delete$/;
const cancelButtonPattern = /^취소$|^Cancel$/;
const seatPlanPlaceholderPattern = /예: 4월 자리|Example: April seats/;
const longStudentName = "A deliberately long student name that must be ellipsized inside a fixed seat";

function createMobileGeometryData() {
  const timestamp = "2026-07-12T00:00:00.000Z";
  const seats = Array.from({ length: 4 }, (_, rowIndex) =>
    Array.from({ length: 3 }, (_, pairIndex) =>
      (["left", "right"] as const).map((side) => {
        const row = rowIndex + 1;
        const pair = pairIndex + 1;
        const seatId = `r${row}-p${pair}-${side}`;
        const studentNumber = (rowIndex * 6) + (pairIndex * 2) + (side === "left" ? 1 : 2);
        const isEmptySeat = seatId === "r1-p1-right";

        return {
          seatId,
          row,
          pair,
          side,
          studentId: isEmptySeat ? null : `student-${studentNumber}`,
          studentName: isEmptySeat
            ? null
            : studentNumber === 1
              ? longStudentName
              : `Student ${studentNumber}`,
          gender: isEmptySeat ? null : studentNumber % 2 === 0 ? "female" : "male",
        };
      }),
    ).flat(),
  ).flat();

  return {
    version: 2,
    classes: [
      {
        id: SEEDED_CLASS_ID,
        name: "Mobile geometry class",
        memo: "",
        layoutTemplate: { rows: 4, pairsPerRow: 3 },
        lastViewedSeatPlanId: SEEDED_SEAT_PLAN_ID,
        createdAt: timestamp,
        updatedAt: timestamp,
      },
    ],
    studentsByClass: {
      [SEEDED_CLASS_ID]: [],
    },
    seatPlansByClass: {
      [SEEDED_CLASS_ID]: [
        {
          id: SEEDED_SEAT_PLAN_ID,
          title: "Mobile geometry plan",
          assignmentMode: "random",
          layoutTemplate: { rows: 4, pairsPerRow: 3 },
          seats,
          createdAt: timestamp,
          updatedAt: timestamp,
        },
      ],
    },
    preferences: {
      language: "en",
      recentClassId: SEEDED_CLASS_ID,
      timerMinutes: 5,
    },
  };
}

async function seedMobileGeometryClassroom(page: Page) {
  const data = createMobileGeometryData();

  await page.addInitScript(
    ({ key, value }) => window.localStorage.setItem(key, JSON.stringify(value)),
    { key: LOCAL_APP_DATA_KEY, value: data },
  );
}

async function tabUntilFocused(page: Page, target: ReturnType<Page["locator"]>, label: string) {
  const focusHistory: string[] = [];

  for (let step = 0; step < 80; step += 1) {
    await page.keyboard.press("Tab");

    if (await target.evaluate((element) => document.activeElement === element)) {
      return;
    }

    focusHistory.push(
      await page.evaluate(() => {
        const activeElement = document.activeElement;
        const label =
          activeElement?.getAttribute("aria-label") ??
          activeElement?.getAttribute("placeholder") ??
          (activeElement?.tagName === "BODY" ? "body" : activeElement?.textContent?.trim());
        return `${activeElement?.tagName ?? "none"}:${label?.slice(0, 80) ?? ""}`;
      }),
    );
  }

  throw new Error(`Keyboard focus did not reach ${label}. ${focusHistory.join(" | ")}`);
}

function captureClientErrors(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  page.on("console", (message) => {
    if (message.type() === "error") {
      consoleErrors.push(message.text());
    }
  });

  page.on("pageerror", (error) => {
    pageErrors.push(error.message);
  });

  return () => {
    expect(pageErrors, "Unexpected page errors").toEqual([]);
    expect(consoleErrors, "Unexpected console errors").toEqual([]);
  };
}

test("home page renders its primary sections", async ({ page }) => {
  const assertNoClientErrors = captureClientErrors(page);

  await page.goto("/");

  await expect(page.locator("main")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: homeTitlePattern })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: seatPlansPattern })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: randomPickerPattern })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: timerPattern })).toBeVisible();

  await page.getByRole("button", { name: englishButtonPattern }).click();
  await expect(page.getByRole("heading", { level: 1, name: /Classroom Seat Shuffle Hub/ })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: /Seat plans/ })).toBeVisible();
  assertNoClientErrors();
});

test("manage page renders its primary sections", async ({ page }) => {
  const assertNoClientErrors = captureClientErrors(page);

  await page.goto("/manage");

  await expect(page.locator("main")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: manageTitlePattern })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: classesPattern })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: studentsPattern })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: seatPlansPattern })).toBeVisible();

  await page.getByRole("button", { name: englishButtonPattern }).click();
  await expect(page.getByRole("heading", { level: 1, name: /Teacher Admin Page/ })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: /Seat plans/ })).toBeVisible();

  await page.getByRole("button", { name: addClassButtonPattern }).click();
  const classDialog = page.locator('[role="dialog"]');
  await expect(classDialog).toBeVisible();
  await page.locator("#class-name-manage").fill("Class A");
  await classDialog.getByRole("button", { name: saveButtonPattern }).click();

  await page.locator("#student-name-manage").fill("Kim");
  await page.getByRole("button", { name: addStudentButtonPattern }).click();
  await expect(page.getByText("Kim")).toBeVisible();

  await page.getByPlaceholder(seatPlanPlaceholderPattern).fill("April plan");
  await page.getByRole("button", { name: createSeatPlanButtonPattern }).click();

  await page.getByRole("button", { name: /Kim/ }).first().click();
  await expect(page.getByTestId("seat-selection-announcement")).toContainText(/Selected|선택/);

  const deleteStudentButton = page.getByRole("button", { name: deleteButtonPattern }).first();
  await deleteStudentButton.click();

  const confirmDialog = page.locator('[role="dialog"]');
  const cancelButton = confirmDialog.getByRole("button", { name: cancelButtonPattern });
  const confirmDeleteButton = confirmDialog.getByRole("button", { name: deleteButtonPattern });

  await expect(confirmDialog).toBeVisible();
  await expect(cancelButton).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(confirmDeleteButton).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(cancelButton).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(confirmDialog).toHaveCount(0);
  await expect(deleteStudentButton).toBeFocused();

  await deleteStudentButton.click();
  await expect(confirmDialog).toBeVisible();
  await confirmDeleteButton.click();
  await expect(page.getByRole("button", { name: deleteButtonPattern })).toHaveCount(0);
  await expect(page.locator("#student-name-manage")).toBeFocused();
  assertNoClientErrors();
});

test("mobile seat board keeps deterministic row widths, ellipsis, and touch scrolling", async (
  { page },
  testInfo,
) => {
  test.skip(testInfo.project.name !== "mobile-chromium", "Mobile geometry is covered by the mobile project.");
  await seedMobileGeometryClassroom(page);
  await page.goto("/");

  const board = page.getByRole("grid", { name: "Seat board" });
  await expect(board).toBeVisible();
  await expect(board.getByRole("row")).toHaveCount(4);

  const firstRowSeats = board.locator('[data-seat-id^="r1-"]');
  await expect(firstRowSeats).toHaveCount(6);
  const pairTrack = board.getByTestId("seat-pair-track");
  await expect(pairTrack).toHaveCount(4);

  const geometry = await board.evaluate((element) => {
    const firstRow = Array.from(element.querySelectorAll<HTMLElement>('[data-seat-id^="r1-"]'));
    const pairs = Array.from(element.querySelectorAll<HTMLElement>("[data-seat-pair]"));
    const pairTrackElement = element.querySelector<HTMLElement>('[data-testid="seat-pair-track"]');
    const longNameElement = element.querySelector<HTMLElement>('[data-seat-name="r1-p1-left"]');

    return {
      clientWidth: element.clientWidth,
      scrollWidth: element.scrollWidth,
      rowTops: firstRow.map((seat) => Math.round(seat.getBoundingClientRect().top)),
      pairTrackWidth: pairTrackElement?.getBoundingClientRect().width ?? 0,
      pairWidths: pairs.slice(0, 3).map((pair) => pair.getBoundingClientRect().width),
      longName: longNameElement
        ? {
            clientWidth: longNameElement.clientWidth,
            scrollWidth: longNameElement.scrollWidth,
            textOverflow: window.getComputedStyle(longNameElement).textOverflow,
            whiteSpace: window.getComputedStyle(longNameElement).whiteSpace,
            writingMode: window.getComputedStyle(longNameElement).writingMode,
          }
        : null,
      documentOverflow: document.documentElement.scrollWidth > window.innerWidth,
    };
  });

  expect(new Set(geometry.rowTops).size).toBe(1);
  expect(geometry.pairTrackWidth).toBeGreaterThanOrEqual(564);
  expect(geometry.pairTrackWidth).toBeLessThan(600);
  expect(geometry.pairWidths.every((width) => width >= 179 && width <= 181)).toBe(true);
  expect(geometry.scrollWidth).toBeGreaterThan(geometry.clientWidth);
  expect(geometry.scrollWidth).toBeLessThan(700);
  expect(geometry.documentOverflow).toBe(false);
  expect(geometry.longName).not.toBeNull();
  expect(geometry.longName).toMatchObject({ textOverflow: "ellipsis", whiteSpace: "nowrap", writingMode: "horizontal-tb" });
  expect(geometry.longName?.scrollWidth).toBeGreaterThan(geometry.longName?.clientWidth ?? 0);
  await expect(board.locator('[data-seat-id="r1-p1-left"]')).toHaveAttribute(
    "aria-label",
    new RegExp(longStudentName),
  );

  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });

  const mobileContext = await page.evaluate(() => ({
    coarsePointer: window.matchMedia("(pointer: coarse)").matches,
    maxTouchPoints: navigator.maxTouchPoints,
    userAgent: navigator.userAgent,
  }));
  expect(mobileContext.coarsePointer).toBe(true);
  expect(mobileContext.maxTouchPoints).toBeGreaterThan(0);
  expect(mobileContext.userAgent).toMatch(/Mobile/);

  await board.evaluate((element) => {
    element.scrollLeft = 0;
  });
  await board.scrollIntoViewIfNeeded();
  const boardBox = await board.boundingBox();
  expect(boardBox).not.toBeNull();

  if (!boardBox) {
    throw new Error("Seat board has no bounding box.");
  }

  await cdp.send("Input.synthesizeScrollGesture", {
    gestureSourceType: "touch",
    x: boardBox.x + boardBox.width - 36,
    y: boardBox.y + Math.min(60, boardBox.height / 2),
    xDistance: -240,
    yDistance: 0,
    speed: 800,
  });
  await expect.poll(async () => board.evaluate((element) => element.scrollLeft)).toBeGreaterThan(20);
});

test("seat grid keyboard order skips empty cells and keeps focus visible with reduced motion", async (
  { page },
  testInfo,
) => {
  test.skip(testInfo.project.name !== "mobile-chromium", "Mobile keyboard treatment is covered by the mobile project.");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await seedMobileGeometryClassroom(page);
  await page.goto("/manage");

  const board = page.getByRole("grid", { name: "Seat board" });
  const planItem = page.getByRole("button", { name: /Mobile geometry plan/ }).first();
  const firstSeat = page.locator('[data-seat-button-id="r1-p1-left"]');
  const nextSeat = page.locator('[data-seat-button-id="r1-p2-left"]');
  const focusedSeat = page.locator('[data-seat-button-id="r1-p3-left"]');
  const emptyCell = board.locator('[data-seat-id="r1-p1-right"]');

  await expect(board.getByRole("row")).toHaveCount(4);
  await expect(board.getByRole("gridcell")).toHaveCount(24);
  await expect(emptyCell).toHaveAttribute("aria-label", /empty/i);
  await expect(emptyCell.getByRole("button")).toHaveCount(0);
  await expect(firstSeat).toHaveAttribute("aria-pressed", "false");
  await expect(firstSeat).toHaveAccessibleName(new RegExp(longStudentName));
  await expect(firstSeat.locator("xpath=..")).not.toHaveAttribute("aria-label");

  await tabUntilFocused(page, planItem, "the seat-plan item");
  await expect(planItem).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(firstSeat).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(nextSeat).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(focusedSeat).toBeFocused();

  const focusStyle = await focusedSeat.evaluate((element) => {
    const style = window.getComputedStyle(element);
    return {
      boxShadow: style.boxShadow,
      outlineColor: style.outlineColor,
      outlineStyle: style.outlineStyle,
      transitionDuration: style.transitionDuration,
      transform: style.transform,
    };
  });

  expect(focusStyle.outlineStyle !== "none" || focusStyle.boxShadow !== "none").toBe(true);
  expect(focusStyle.outlineColor).not.toBe("rgba(0, 0, 0, 0)");
  expect(focusStyle.boxShadow).toContain("inset");
  expect(focusStyle.transitionDuration).toBe("0s");
  expect(focusStyle.transform).toBe("none");

  const planFocusStyle = await planItem.evaluate((element) => {
    const style = window.getComputedStyle(element);
    return { boxShadow: style.boxShadow, outlineStyle: style.outlineStyle };
  });
  expect(planFocusStyle.outlineStyle !== "none" || planFocusStyle.boxShadow !== "none").toBe(true);

  const boardBox = await board.boundingBox();
  const seatBox = await focusedSeat.boundingBox();

  if (!boardBox || !seatBox) {
    throw new Error("Focused seat or board has no bounding box.");
  }

  expect(await board.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
  expect(seatBox.x).toBeGreaterThanOrEqual(boardBox.x);
  expect(seatBox.x + seatBox.width).toBeLessThanOrEqual(boardBox.x + boardBox.width);
});
