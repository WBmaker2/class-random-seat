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

function createMobileGeometryData() {
  const timestamp = "2026-07-12T00:00:00.000Z";
  const seats = Array.from({ length: 4 }, (_, rowIndex) =>
    Array.from({ length: 3 }, (_, pairIndex) =>
      (["left", "right"] as const).map((side) => {
        const row = rowIndex + 1;
        const pair = pairIndex + 1;
        const seatId = `r${row}-p${pair}-${side}`;
        const studentNumber = (rowIndex * 6) + (pairIndex * 2) + (side === "left" ? 1 : 2);

        return {
          seatId,
          row,
          pair,
          side,
          studentId: `student-${studentNumber}`,
          studentName: `Student ${studentNumber} With A Long Name`,
          gender: studentNumber % 2 === 0 ? "female" : "male",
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

test("mobile seat board preserves four rows and three desk pairs without document overflow", async (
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

  const geometry = await board.evaluate((element) => {
    const firstRow = Array.from(element.querySelectorAll<HTMLElement>('[data-seat-id^="r1-"]'));
    const names = Array.from(element.querySelectorAll<HTMLElement>("[data-seat-name]"));

    return {
      clientWidth: element.clientWidth,
      scrollWidth: element.scrollWidth,
      rowTops: firstRow.map((seat) => Math.round(seat.getBoundingClientRect().top)),
      names: names.map((name) => {
        const style = window.getComputedStyle(name);
        return { whiteSpace: style.whiteSpace, writingMode: style.writingMode };
      }),
      documentOverflow: document.documentElement.scrollWidth > window.innerWidth,
    };
  });

  expect(new Set(geometry.rowTops).size).toBe(1);
  expect(geometry.scrollWidth).toBeGreaterThan(geometry.clientWidth);
  expect(geometry.documentOverflow).toBe(false);
  expect(geometry.names).toHaveLength(24);
  expect(geometry.names).toEqual(
    expect.arrayContaining([{ whiteSpace: "nowrap", writingMode: "horizontal-tb" }]),
  );
  expect(
    geometry.names.every(
      (name) => name.whiteSpace === "nowrap" && name.writingMode === "horizontal-tb",
    ),
  ).toBe(true);
});

test("selectable seats have visible keyboard focus and respect reduced motion", async (
  { page },
  testInfo,
) => {
  test.skip(testInfo.project.name !== "mobile-chromium", "Mobile keyboard treatment is covered by the mobile project.");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await seedMobileGeometryClassroom(page);
  await page.goto("/manage");

  const seat = page.locator('[data-seat-button-id="r1-p1-left"]');
  await seat.focus();
  await expect(seat).toBeFocused();

  const focusStyle = await seat.evaluate((element) => {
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
  expect(focusStyle.transitionDuration).toBe("0s");
  expect(focusStyle.transform).toBe("none");
});
