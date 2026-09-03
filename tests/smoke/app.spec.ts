import { readFile } from "node:fs/promises";
import { expect, Page, test } from "@playwright/test";

const LOCAL_APP_DATA_KEY = "class-random-seat-app-data";
const LOCAL_RECOVERY_DATA_KEY = "class-random-seat-app-data-recovery";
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
const manageSectionNavPattern = /관리 섹션|Management sections/;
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
  const students = seats
    .filter((seat) => seat.studentId)
    .map((seat) => ({
      id: seat.studentId as string,
      name: seat.studentName as string,
      gender: seat.gender as "male" | "female",
      createdAt: timestamp,
      updatedAt: timestamp,
    }));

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
      [SEEDED_CLASS_ID]: students,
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

test("random picker changes the ordered result at a cycle boundary", async ({ page }) => {
  await seedDeterministicRandomPickerWorkspace(page);
  await page.goto("/");

  await page.getByRole("button", { name: "2", exact: true }).click();
  const drawButton = page.getByTestId("draw-students-button");
  const results = page.getByTestId("picker-results");

  await drawButton.click();
  await expect(results).toBeVisible();
  const firstOrder = await results.locator("[data-student-id]").evaluateAll((items) =>
    items.map((item) => item.getAttribute("data-student-id")),
  );

  await drawButton.click();
  await expect(results).toBeVisible();
  const secondOrder = await results.locator("[data-student-id]").evaluateAll((items) =>
    items.map((item) => item.getAttribute("data-student-id")),
  );

  expect(secondOrder).toHaveLength(2);
  expect(secondOrder).not.toEqual(firstOrder);
  await expect(drawButton).toBeEnabled();
});

test("manage page renders its primary sections", async ({ page }, testInfo) => {
  const assertNoClientErrors = captureClientErrors(page);

  await page.goto("/manage");

  await expect(page.locator("main")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: manageTitlePattern })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: classesPattern })).toBeVisible();

  const sectionNav = page.getByRole("navigation", { name: manageSectionNavPattern });
  if (testInfo.project.name === "mobile-chromium") {
    await expect(sectionNav.getByRole("button", { name: classesPattern })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await sectionNav.getByRole("button", { name: studentsPattern }).click();
    await expect(page.getByRole("heading", { level: 2, name: studentsPattern })).toBeVisible();
    await sectionNav.getByRole("button", { name: seatPlansPattern }).click();
    await expect(page.getByRole("heading", { level: 2, name: seatPlansPattern })).toBeVisible();
    await sectionNav.getByRole("button", { name: classesPattern }).click();
  } else {
    await expect(page.getByRole("heading", { level: 2, name: studentsPattern })).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: seatPlansPattern })).toBeVisible();
  }

  await page.getByRole("button", { name: englishButtonPattern }).click();
  await expect(page.getByRole("heading", { level: 1, name: /Teacher Admin Page/ })).toBeVisible();
  const englishSectionNav = page.getByRole("navigation", { name: "Management sections" });
  if (testInfo.project.name === "mobile-chromium") {
    await englishSectionNav.getByRole("button", { name: "Seat plans" }).click();
    await expect(page.getByRole("heading", { level: 2, name: /Seat plans/ })).toBeVisible();
    await englishSectionNav.getByRole("button", { name: "Classes" }).click();
  } else {
    await expect(page.getByRole("heading", { level: 2, name: /Seat plans/ })).toBeVisible();
  }

  await page.getByRole("button", { name: addClassButtonPattern }).click();
  const classDialog = page.locator('[role="dialog"]');
  await expect(classDialog).toBeVisible();
  await page.locator("#class-name-manage").fill("Class A");
  await classDialog.getByRole("button", { name: saveButtonPattern }).click();

  if (testInfo.project.name === "mobile-chromium") {
    await englishSectionNav.getByRole("button", { name: "Students" }).click();
  }
  await page.locator("#student-name-manage").fill("Kim");
  await page.getByRole("button", { name: addStudentButtonPattern }).click();
  await expect(page.getByTestId("manage-section-students").getByText("Kim", { exact: true })).toBeVisible();

  if (testInfo.project.name === "mobile-chromium") {
    await englishSectionNav.getByRole("button", { name: "Seat plans" }).click();
  }
  await page.getByPlaceholder(seatPlanPlaceholderPattern).fill("April plan");
  await page.getByRole("button", { name: createSeatPlanButtonPattern }).click();

  await page.getByRole("grid", { name: "Seat board" }).getByRole("button", { name: /Kim/ }).click();
  await expect(page.getByTestId("seat-selection-announcement")).toContainText(/Selected|선택/);

  if (testInfo.project.name === "mobile-chromium") {
    await englishSectionNav.getByRole("button", { name: "Students" }).click();
  }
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

test("seat grid keyboard order includes empty seats and keeps focus visible with reduced motion", async (
  { page },
  testInfo,
) => {
  test.skip(testInfo.project.name !== "mobile-chromium", "Mobile keyboard treatment is covered by the mobile project.");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await seedMobileGeometryClassroom(page);
  await page.goto("/manage");
  await page
    .getByRole("navigation", { name: "Management sections" })
    .getByRole("button", { name: "Seat plans" })
    .click();

  const board = page.getByRole("grid", { name: "Seat board" });
  const planItem = page
    .getByTestId("manage-section-seat-plans")
    .getByRole("button", { name: /^Mobile geometry plan/ });
  const deletePlanButton = page.getByRole("button", { name: "Delete seat plan: Mobile geometry plan" });
  const firstSeat = page.locator('[data-seat-button-id="r1-p1-left"]');
  const nextSeat = page.locator('[data-seat-button-id="r1-p2-left"]');
  const focusedSeat = page.locator('[data-seat-button-id="r1-p3-left"]');
  const emptyCell = board.locator('[data-seat-id="r1-p1-right"]');
  const emptySeat = page.locator('[data-seat-button-id="r1-p1-right"]');

  await expect(board.getByRole("row")).toHaveCount(4);
  await expect(board.getByRole("gridcell")).toHaveCount(24);
  await expect(emptyCell).not.toHaveAttribute("aria-label");
  await expect(emptySeat).toHaveCount(1);
  await expect(emptySeat).toHaveAttribute("aria-pressed", "false");
  await expect(emptySeat).toHaveAccessibleName(/empty/i);
  await expect(firstSeat).toHaveAttribute("aria-pressed", "false");
  await expect(firstSeat).toHaveAccessibleName(new RegExp(longStudentName));
  await expect(firstSeat.locator("xpath=..")).not.toHaveAttribute("aria-label");

  await tabUntilFocused(page, planItem, "the seat-plan item");
  await expect(planItem).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(deletePlanButton).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(firstSeat).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(emptySeat).toBeFocused();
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

test("seat plan can swap a named seat with an empty seat", async ({ page }, testInfo) => {
  const assertNoClientErrors = captureClientErrors(page);

  await seedMobileGeometryClassroom(page);
  await page.goto("/manage");

  if (testInfo.project.name === "mobile-chromium") {
    await page
      .getByRole("navigation", { name: "Management sections" })
      .getByRole("button", { name: "Seat plans" })
      .click();
  }

  const board = page.getByRole("grid", { name: "Seat board" });
  const namedSeat = board.locator('[data-seat-button-id="r1-p1-left"]');
  const emptySeat = board.locator('[data-seat-button-id="r1-p1-right"]');
  const swapButton = page.getByRole("button", { name: "Swap the selected 2 seats" });

  await expect(namedSeat).toHaveAccessibleName(new RegExp(longStudentName));
  await expect(emptySeat).toHaveAccessibleName(/Empty seat/i);

  await namedSeat.click();
  await expect(swapButton).toBeDisabled();
  await emptySeat.click();
  await expect(swapButton).toBeEnabled();

  await swapButton.click();
  await expect(namedSeat).toHaveAccessibleName(/Empty seat/i);
  await expect(emptySeat).toHaveAccessibleName(new RegExp(longStudentName));
  expect(await readSeatNames(page)).toEqual(
    expect.arrayContaining([
      { seatId: "r1-p1-left", name: "Empty seat" },
      { seatId: "r1-p1-right", name: longStudentName },
    ]),
  );
  assertNoClientErrors();
});

function createManagementWorkspaceData() {
  const timestamp = "2026-07-12T00:00:00.000Z";
  const classAlphaId = "class-alpha";
  const classBetaId = "class-beta";
  const firstPlanId = "seatplan-first";
  const secondPlanId = "seatplan-second";
  const students = [
    {
      id: "student-kim",
      name: "Kim",
      gender: "male",
      createdAt: timestamp,
      updatedAt: timestamp,
    },
    {
      id: "student-lee",
      name: "Lee",
      gender: "female",
      createdAt: timestamp,
      updatedAt: timestamp,
    },
  ];
  const seats = [
    {
      seatId: "r1-p1-left",
      row: 1,
      pair: 1,
      side: "left",
      studentId: "student-kim",
      studentName: "Kim",
      gender: "male",
    },
    {
      seatId: "r1-p1-right",
      row: 1,
      pair: 1,
      side: "right",
      studentId: "student-lee",
      studentName: "Lee",
      gender: "female",
    },
  ];

  return {
    version: 2,
    classes: [
      {
        id: classAlphaId,
        name: "Alpha",
        memo: "",
        layoutTemplate: { rows: 1, pairsPerRow: 1 },
        lastViewedSeatPlanId: secondPlanId,
        createdAt: timestamp,
        updatedAt: timestamp,
      },
      {
        id: classBetaId,
        name: "Beta",
        memo: "",
        layoutTemplate: { rows: 1, pairsPerRow: 1 },
        createdAt: timestamp,
        updatedAt: timestamp,
      },
    ],
    studentsByClass: {
      [classAlphaId]: students,
      [classBetaId]: [],
    },
    seatPlansByClass: {
      [classAlphaId]: [
        {
          id: firstPlanId,
          title: "First plan",
          assignmentMode: "random",
          layoutTemplate: { rows: 1, pairsPerRow: 1 },
          seats,
          createdAt: timestamp,
          updatedAt: timestamp,
        },
        {
          id: secondPlanId,
          title: "Second plan",
          assignmentMode: "random",
          layoutTemplate: { rows: 1, pairsPerRow: 1 },
          seats,
          createdAt: timestamp,
          updatedAt: timestamp,
        },
      ],
      [classBetaId]: [],
    },
    preferences: {
      language: "ko",
      recentClassId: classAlphaId,
      timerMinutes: 5,
    },
  };
}

async function seedManagementWorkspace(page: Page) {
  const data = createManagementWorkspaceData();

  await page.addInitScript(
    ({ key, value }) => window.localStorage.setItem(key, JSON.stringify(value)),
    { key: LOCAL_APP_DATA_KEY, value: data },
  );
}

async function seedDeterministicManagementWorkspace(page: Page) {
  await seedManagementWorkspace(page);
  await page.addInitScript(() => {
    Math.random = () => 0;
  });
}

async function seedDeterministicRandomPickerWorkspace(page: Page) {
  await seedManagementWorkspace(page);
  await page.addInitScript(() => {
    Math.random = () => 0.999999;
  });
}

async function seedWorkspaceWithBlockedPersistence(page: Page) {
  await seedManagementWorkspace(page);
  await page.addInitScript((key) => {
    const originalSetItem = Storage.prototype.setItem;
    let blocked = true;

    Object.defineProperty(window, "__releaseAppDataPersistence", {
      configurable: true,
      value: () => {
        blocked = false;
      },
    });
    Storage.prototype.setItem = function setItemWithFailure(storageKey, value) {
      if (blocked && storageKey === key) {
        throw new DOMException("Storage quota exceeded", "QuotaExceededError");
      }

      return originalSetItem.call(this, storageKey, value);
    };
  }, LOCAL_APP_DATA_KEY);
}

function createRecoveryWorkspaceData() {
  const recovery = createManagementWorkspaceData();

  recovery.classes = recovery.classes.map((classroom) =>
    classroom.id === "class-alpha" ? { ...classroom, name: "Recovery target" } : classroom,
  );

  return recovery;
}

async function seedWorkspaceWithRecoveryAndBlockedPrimaryPersistence(page: Page) {
  await seedManagementWorkspace(page);
  const recovery = JSON.stringify(createRecoveryWorkspaceData(), null, 2);
  await page.addInitScript(
    ({ key, value }) => window.localStorage.setItem(key, value),
    { key: LOCAL_RECOVERY_DATA_KEY, value: recovery },
  );
  await page.addInitScript((key) => {
    const originalSetItem = Storage.prototype.setItem;
    let blocked = true;

    Object.defineProperty(window, "__releaseRecoveryPrimaryPersistence", {
      configurable: true,
      value: () => {
        blocked = false;
      },
    });
    Storage.prototype.setItem = function setItemWithRecoveryFailure(storageKey, value) {
      if (blocked && storageKey === key) {
        throw new DOMException("Storage quota exceeded", "QuotaExceededError");
      }

      return originalSetItem.call(this, storageKey, value);
    };
  }, LOCAL_APP_DATA_KEY);

  return recovery;
}

async function seedWorkspaceWithRecovery(page: Page) {
  await seedManagementWorkspace(page);
  await page.addInitScript(
    ({ key, value }) => window.localStorage.setItem(key, value),
    { key: LOCAL_RECOVERY_DATA_KEY, value: JSON.stringify(createManagementWorkspaceData()) },
  );
}

async function seedHomeWithBlockedPersistence(page: Page) {
  await seedManagementWorkspace(page);
  await page.addInitScript((key) => {
    const originalSetItem = Storage.prototype.setItem;
    let blocked = true;

    Object.defineProperty(window, "__releaseHomePersistence", {
      configurable: true,
      value: () => {
        blocked = false;
      },
    });
    Storage.prototype.setItem = function setItemWithHomeFailure(storageKey, value) {
      if (blocked && storageKey === key) {
        throw new DOMException("Storage quota exceeded", "QuotaExceededError");
      }

      return originalSetItem.call(this, storageKey, value);
    };
  }, LOCAL_APP_DATA_KEY);
}

async function seedZeroStudentLastPlanWorkspace(page: Page) {
  const data = createManagementWorkspaceData();

  data.studentsByClass["class-alpha"] = [];
  data.seatPlansByClass["class-alpha"] = [data.seatPlansByClass["class-alpha"][0]];
  data.classes = data.classes.map((classroom) =>
    classroom.id === "class-alpha"
      ? { ...classroom, lastViewedSeatPlanId: "seatplan-first" }
      : classroom,
  );

  await page.addInitScript(
    ({ key, value }) => window.localStorage.setItem(key, JSON.stringify(value)),
    { key: LOCAL_APP_DATA_KEY, value: data },
  );
}

async function readSeatNames(page: Page) {
  return page.getByRole("grid", { name: "Seat board" }).evaluate((board) =>
    Array.from(board.querySelectorAll<HTMLElement>("[data-seat-id]")).map((seat) => ({
      seatId: seat.dataset.seatId,
      name: seat.querySelector<HTMLElement>("[data-seat-name]")?.textContent?.trim(),
    })),
  );
}

async function prepareRandomizedPlanForUndo(page: Page, isMobile: boolean) {
  await page.goto("/manage");
  const nav = page.getByRole("navigation", { name: "관리 섹션" });

  if (isMobile) {
    await nav.getByRole("button", { name: "자리표" }).click();
  }
  await page.getByRole("button", { name: "랜덤 재배정" }).click();
  await expect(page.getByRole("button", { name: "실행 취소" })).toBeVisible();

  return nav;
}

test("update history opens from home and restores focus after Escape and close", async ({ page }) => {
  await page.goto("/");

  const trigger = page.getByRole("button", { name: "업데이트 내역" });
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "업데이트 내역" });
  await expect(dialog).toContainText("2026-03-17");
  await expect(dialog).toContainText("2026-07-12");
  await expect(dialog).toContainText("관리 워크스페이스 재설계");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();

  await trigger.click();
  await dialog.getByRole("button", { name: "닫기" }).click();
  await expect(trigger).toBeFocused();
});

test("update history makes classroom controls inert and restores body state on close", async ({ page }) => {
  await page.goto("/");

  const trigger = page.getByRole("button", { name: "업데이트 내역" });
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "업데이트 내역" });
  const closeButton = dialog.getByRole("button", { name: "닫기" });

  await expect(closeButton).toBeFocused();
  await expect.poll(() =>
    page.evaluate(() => ({
      bodyOverflow: document.body.style.overflow,
      mainInert: document.querySelector("main")?.inert,
    })),
  ).toEqual({ bodyOverflow: "hidden", mainInert: true });

  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expect.poll(() =>
    page.evaluate(() => ({
      bodyOverflow: document.body.style.overflow,
      mainInert: document.querySelector("main")?.inert,
    })),
  ).toEqual({ bodyOverflow: "", mainInert: false });
});

test("update history is available on the management page", async ({ page }) => {
  await page.goto("/manage");

  const trigger = page.getByRole("button", { name: "업데이트 내역" });
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "업데이트 내역" });
  await expect(dialog).toContainText("개발 시작");
  await expect(dialog).toContainText("최근 개선");
  await expect(dialog).toContainText("2026-03-17");
  await expect(dialog).toContainText("2026-07-12");
  await expect(dialog).toContainText("관리 워크스페이스 재설계");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();

  await trigger.click();
  await dialog.getByRole("button", { name: "닫기" }).click();
  await expect(trigger).toBeFocused();
});

test("home persistence warning routes to the JSON backup workspace while saving remains blocked", async ({ page }) => {
  await seedHomeWithBlockedPersistence(page);
  await page.goto("/");

  await page.getByRole("button", { name: "Beta" }).click();
  const warning = page.getByTestId("persistence-warning");
  await expect(warning).toBeVisible();

  await warning.getByRole("link", { name: /백업/ }).click();
  await expect(page).toHaveURL(/\/manage\?section=backup/);
  await expect(page.getByTestId("manage-section-backup")).toBeVisible();
});

test("home persistence warning remains through failed retries and clears after selection and timer saves retry", async ({ page }) => {
  await seedHomeWithBlockedPersistence(page);
  await page.goto("/");

  await page.getByRole("button", { name: "Beta" }).click();
  await page.locator("#custom-minutes-home").fill("10");
  await page.locator("#custom-minutes-home").blur();
  const warning = page.getByTestId("persistence-warning");
  await expect(warning).toBeVisible();
  await warning.getByRole("button", { name: "다시 시도" }).click();
  await expect(warning).toBeVisible();

  await page.evaluate(() => {
    (window as Window & { __releaseHomePersistence: () => void }).__releaseHomePersistence();
  });
  await warning.getByRole("button", { name: "다시 시도" }).click();
  await expect(warning).toHaveCount(0);
  await expect(page.getByRole("status")).toContainText("저장");
});

test("management dialogs keep typed class input focused and restore the modal environment", async ({ page }) => {
  await page.goto("/manage");

  const trigger = page.getByRole("button", { name: addClassButtonPattern });
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: /학급 등록|Add class/ });
  const input = dialog.locator("#class-name-manage");

  await input.click();
  await input.pressSequentially("Sequential class");
  await expect(input).toHaveValue("Sequential class");
  await expect(input).toBeFocused();
  await expect.poll(() =>
    page.evaluate(() => ({
      bodyOverflow: document.body.style.overflow,
      mainInert: document.querySelector("main")?.inert,
    })),
  ).toEqual({ bodyOverflow: "hidden", mainInert: true });

  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expect.poll(() =>
    page.evaluate(() => ({
      bodyOverflow: document.body.style.overflow,
      mainInert: document.querySelector("main")?.inert,
    })),
  ).toEqual({ bodyOverflow: "", mainInert: false });
});

test("mobile management navigation keeps one section active at a time", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile-chromium", "Mobile navigation is covered by the mobile project.");
  await seedManagementWorkspace(page);
  await page.goto("/manage");

  const nav = page.getByRole("navigation", { name: "관리 섹션" });
  await expect(nav.getByRole("button", { name: "학급" })).toHaveAttribute("aria-current", "page");
  await nav.getByRole("button", { name: "학생" }).click();
  await expect(page.getByTestId("manage-section-students")).toBeVisible();
  await expect(page.getByTestId("manage-section-classes")).toHaveCount(0);
  await nav.getByRole("button", { name: "백업" }).click();
  await expect(page.getByTestId("manage-section-backup")).toBeVisible();
  await expect(page.getByTestId("manage-section-students")).toHaveCount(0);
});

test("teacher actions confirm deletions, fall back after deleting a seat plan, and undo reassignment", async ({ page }) => {
  await seedManagementWorkspace(page);
  await page.goto("/manage");
  const nav = page.getByRole("navigation", { name: "관리 섹션" });
  await nav.getByRole("button", { name: "자리표" }).click();

  await page.getByRole("button", { name: "자리표 삭제: Second plan" }).click();
  const dialog = page.getByRole("dialog", { name: "자리표 삭제" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "삭제" }).click();
  await expect(page.getByRole("button", { name: /^First plan 성별 구분 없이 랜덤/ })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("seat-plan-select-seatplan-first")).toBeFocused();

  await page.getByRole("button", { name: "랜덤 재배정" }).click();
  const undo = page.getByRole("button", { name: "실행 취소" });
  await expect(undo).toBeVisible();
  await undo.click();
  await expect(undo).toHaveCount(0);

  await nav.getByRole("button", { name: "학급" }).click();
  await page.getByRole("button", { name: "학급 삭제: Beta" }).click();
  const classDialog = page.getByRole("dialog", { name: "학급 삭제" });
  await expect(classDialog).toContainText("Beta");
  await classDialog.getByRole("button", { name: "삭제" }).click();
  await expect(page.getByRole("button", { name: /Beta/ })).toHaveCount(0);
  await expect(page.getByTestId("class-select-class-alpha")).toBeFocused();
});

test("random reassignment restores exact seats, then student deletion removes unsafe undo and persisted PII", async ({ page }, testInfo) => {
  await seedDeterministicManagementWorkspace(page);
  await page.goto("/manage");
  const nav = page.getByRole("navigation", { name: "관리 섹션" });
  await nav.getByRole("button", { name: "자리표" }).click();

  const beforeRandom = await readSeatNames(page);
  expect(beforeRandom).toEqual([
    { seatId: "r1-p1-left", name: "Kim" },
    { seatId: "r1-p1-right", name: "Lee" },
  ]);

  await page.getByRole("button", { name: "랜덤 재배정" }).click();
  const afterRandom = await readSeatNames(page);
  expect(afterRandom).toEqual([
    { seatId: "r1-p1-left", name: "Lee" },
    { seatId: "r1-p1-right", name: "Kim" },
  ]);

  await page.getByRole("button", { name: "실행 취소" }).click();
  await expect.poll(() => readSeatNames(page)).toEqual(beforeRandom);

  await page.getByRole("button", { name: "랜덤 재배정" }).click();
  await expect.poll(() => readSeatNames(page)).toEqual(afterRandom);
  if (testInfo.project.name === "mobile-chromium") {
    await nav.getByRole("button", { name: "학생" }).click();
  }
  await page.getByRole("button", { name: /^삭제$/ }).first().click();
  const deleteDialog = page.getByRole("dialog", { name: "삭제" });
  await deleteDialog.getByRole("button", { name: "삭제" }).click();

  if (testInfo.project.name === "mobile-chromium") {
    await nav.getByRole("button", { name: "자리표" }).click();
  }
  await expect(page.getByRole("button", { name: "실행 취소" })).toHaveCount(0);
  await expect.poll(async () =>
    page.evaluate((key) => JSON.parse(window.localStorage.getItem(key) ?? "{}"), LOCAL_APP_DATA_KEY),
  ).toMatchObject({
    studentsByClass: { "class-alpha": [expect.objectContaining({ id: "student-lee" })] },
  });
  const savedData = await page.evaluate((key) => JSON.parse(window.localStorage.getItem(key) ?? "{}"), LOCAL_APP_DATA_KEY);
  const savedSeats = savedData.seatPlansByClass["class-alpha"].flatMap((plan: { seats: unknown[] }) => plan.seats) as Array<{
    studentId: string | null;
    studentName: string | null;
    gender: string | null;
  }>;
  expect(savedSeats).not.toContainEqual(expect.objectContaining({ studentId: "student-kim" }));
  expect(savedSeats).not.toContainEqual(expect.objectContaining({ studentName: "Kim" }));
  expect(savedSeats).not.toContainEqual(expect.objectContaining({ gender: "male" }));
});

test("all management mutations invalidate rerandomization undo", async ({ page }, testInfo) => {
  await seedDeterministicManagementWorkspace(page);
  const isMobile = testInfo.project.name === "mobile-chromium";

  await prepareRandomizedPlanForUndo(page, isMobile);
  await page.getByTestId("seat-plan-select-seatplan-first").click();
  await expect(page.getByRole("button", { name: "실행 취소" })).toHaveCount(0);

  await prepareRandomizedPlanForUndo(page, isMobile);
  const seatButtons = page.getByRole("grid", { name: "Seat board" }).getByRole("button");
  await seatButtons.nth(0).click();
  await seatButtons.nth(1).click();
  await page.getByRole("button", { name: "선택한 2자리 바꾸기" }).click();
  await expect(page.getByRole("button", { name: "실행 취소" })).toHaveCount(0);

  await prepareRandomizedPlanForUndo(page, isMobile);
  await page.getByPlaceholder(seatPlanPlaceholderPattern).fill("New plan");
  await page.getByRole("button", { name: "자리표 만들기" }).click();
  await expect(page.getByRole("button", { name: "실행 취소" })).toHaveCount(0);

  await prepareRandomizedPlanForUndo(page, isMobile);
  await page.getByRole("button", { name: "자리표 삭제: Second plan" }).click();
  await expect(page.getByRole("button", { name: "실행 취소" })).toHaveCount(0);
  await page.getByRole("dialog", { name: "자리표 삭제" }).getByRole("button", { name: "취소" }).click();

  const classNav = await prepareRandomizedPlanForUndo(page, isMobile);
  await classNav.getByRole("button", { name: "학급" }).click();
  await page.getByTestId("class-select-class-beta").click();
  await expect(page.getByRole("button", { name: "실행 취소" })).toHaveCount(0);

  await prepareRandomizedPlanForUndo(page, isMobile);
  await page.getByRole("navigation", { name: "관리 섹션" }).getByRole("button", { name: "학급" }).click();
  await page.getByRole("button", { name: "학급 삭제: Beta" }).click();
  await expect(page.getByRole("button", { name: "실행 취소" })).toHaveCount(0);
  await page.getByRole("dialog", { name: "학급 삭제" }).getByRole("button", { name: "취소" }).click();

  const studentNav = await prepareRandomizedPlanForUndo(page, isMobile);
  await studentNav.getByRole("button", { name: "학생" }).click();
  await page.locator("#student-name-manage").fill("Choi");
  await page.getByRole("button", { name: "학생 등록" }).click();
  if (isMobile) {
    await studentNav.getByRole("button", { name: "자리표" }).click();
  }
  await expect(page.getByRole("button", { name: "실행 취소" })).toHaveCount(0);

  const importNav = await prepareRandomizedPlanForUndo(page, isMobile);
  await importNav.getByRole("button", { name: "학생" }).click();
  await page.locator("#student-import-manage").fill("Song,여");
  await page.getByRole("button", { name: "유효한 학생 가져오기" }).click();
  if (isMobile) {
    await importNav.getByRole("button", { name: "자리표" }).click();
  }
  await expect(page.getByRole("button", { name: "실행 취소" })).toHaveCount(0);

});

test("backup workspace exports JSON and previews import before applying with recovery", async ({ page }, testInfo) => {
  await seedManagementWorkspace(page);
  await page.goto("/manage");
  const nav = page.getByRole("navigation", { name: "관리 섹션" });
  if (testInfo.project.name === "mobile-chromium") {
    await nav.getByRole("button", { name: "자리표" }).click();
  }
  await page.getByRole("button", { name: "랜덤 재배정" }).click();
  await expect(page.getByRole("button", { name: "실행 취소" })).toBeVisible();
  await nav.getByRole("button", { name: "백업" }).click();

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "JSON 내보내기" }).click();
  const exportedDownload = await download;
  expect(exportedDownload.suggestedFilename()).toMatch(/class-random-seat-backup-\d{4}-\d{2}-\d{2}\.json/);
  const exportedPath = await exportedDownload.path();
  expect(exportedPath).not.toBeNull();
  const exported = JSON.parse(await readFile(exportedPath as string, "utf8"));
  expect(exported).toMatchObject({ schemaVersion: 1 });
  expect(exported.appData.classes).toHaveLength(2);
  expect(exported.appData.studentsByClass["class-alpha"]).toHaveLength(2);
  expect(exported.appData.seatPlansByClass["class-alpha"]).toHaveLength(2);

  const imported = createManagementWorkspaceData();
  imported.classes = [
    {
      ...imported.classes[0],
      id: "class-imported",
      name: "Imported class",
      lastViewedSeatPlanId: undefined,
    },
  ];
  imported.studentsByClass = { "class-imported": [] };
  imported.seatPlansByClass = { "class-imported": [] };
  imported.preferences.recentClassId = "class-imported";
  await page.getByTestId("portable-backup-input").setInputFiles({
    name: "portable.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ schemaVersion: 1, savedAt: "2026-07-12T00:00:00.000Z", appData: imported })),
  });

  const preview = page.getByRole("dialog", { name: "가져오기 미리보기" });
  await expect(preview).toContainText("1 학급");
  await preview.getByRole("button", { name: "가져오기 적용" }).click();
  await expect(page.getByRole("button", { name: "이전 로컬 데이터 복구" })).toBeVisible();
  if (testInfo.project.name === "mobile-chromium") {
    await nav.getByRole("button", { name: "자리표" }).click();
  }
  await expect(page.getByRole("button", { name: "실행 취소" })).toHaveCount(0);
  if (testInfo.project.name === "mobile-chromium") {
    await nav.getByRole("button", { name: "학급" }).click();
  }
  await expect(
    page.getByTestId("manage-section-classes").getByRole("button", { name: /^Imported class/ }),
  ).toBeVisible();
  if (testInfo.project.name === "mobile-chromium") {
    await nav.getByRole("button", { name: "백업" }).click();
  }
  await page.getByRole("button", { name: "이전 로컬 데이터 복구" }).click();
  if (testInfo.project.name === "mobile-chromium") {
    await nav.getByRole("button", { name: "자리표" }).click();
  }
  await expect(page.getByRole("button", { name: "실행 취소" })).toHaveCount(0);
  if (testInfo.project.name === "mobile-chromium") {
    await nav.getByRole("button", { name: "학급" }).click();
  }
  await expect(page.getByTestId("manage-section-classes").getByRole("button", { name: /^Alpha/ })).toBeVisible();
  await expect(page.getByTestId("manage-section-classes").getByRole("button", { name: /^Imported class/ })).toHaveCount(0);
});

test("previous-data recovery preserves its exact snapshot after failure and consumes it after success", async ({ page }, testInfo) => {
  const recoveryRaw = await seedWorkspaceWithRecoveryAndBlockedPrimaryPersistence(page);
  await page.goto("/manage");
  const nav = page.getByRole("navigation", { name: "관리 섹션" });
  await nav.getByRole("button", { name: "백업" }).click();

  const recoveryButton = page.getByRole("button", { name: "이전 로컬 데이터 복구" });
  await expect(recoveryButton).toBeVisible();
  await expect.poll(() =>
    page.evaluate((key) => window.localStorage.getItem(key), LOCAL_RECOVERY_DATA_KEY),
  ).toBe(recoveryRaw);
  await recoveryButton.click();

  await expect(page.getByText("현재 데이터를 저장하지 못해 이 작업을 적용하지 않았습니다.")).toBeVisible();
  await expect(recoveryButton).toBeVisible();
  await expect(page.evaluate((key) => window.localStorage.getItem(key), LOCAL_RECOVERY_DATA_KEY)).resolves.toBe(recoveryRaw);

  await page.evaluate(() => {
    (window as Window & { __releaseRecoveryPrimaryPersistence: () => void }).__releaseRecoveryPrimaryPersistence();
  });
  await recoveryButton.click();
  await expect(recoveryButton).toHaveCount(0);
  await expect(page.evaluate((key) => window.localStorage.getItem(key), LOCAL_RECOVERY_DATA_KEY)).resolves.toBeNull();
  await expect(page.getByText("현재 데이터를 저장하지 못해 이 작업을 적용하지 않았습니다.")).toHaveCount(0);

  if (testInfo.project.name === "mobile-chromium") {
    await nav.getByRole("button", { name: "학급" }).click();
  }
  await expect(page.getByTestId("manage-section-classes").getByRole("button", { name: /^Recovery target/ })).toBeVisible();
});

test("a recovery restore cannot resurrect a permanently deleted student", async ({ page }, testInfo) => {
  await seedWorkspaceWithRecovery(page);
  await page.goto("/manage");
  const nav = page.getByRole("navigation", { name: "관리 섹션" });
  if (testInfo.project.name === "mobile-chromium") {
    await nav.getByRole("button", { name: "학생" }).click();
  }

  const students = page.getByTestId("manage-section-students");
  await students.getByRole("button", { name: "삭제" }).first().click();
  await page.getByRole("dialog", { name: "삭제" }).getByRole("button", { name: "삭제" }).click();
  await expect(students.getByText("Kim", { exact: true })).toHaveCount(0);

  if (testInfo.project.name === "mobile-chromium") {
    await nav.getByRole("button", { name: "백업" }).click();
  }
  await page.getByRole("button", { name: "이전 로컬 데이터 복구" }).click();

  if (testInfo.project.name === "mobile-chromium") {
    await nav.getByRole("button", { name: "학생" }).click();
  }
  await expect(students.getByText("Kim", { exact: true })).toHaveCount(0);
});

test("last zero-student seat-plan deletion focuses the title input fallback", async ({ page }) => {
  await seedZeroStudentLastPlanWorkspace(page);
  await page.goto("/manage");
  const nav = page.getByRole("navigation", { name: "관리 섹션" });
  await nav.getByRole("button", { name: "자리표" }).click();

  const titleInput = page.getByTestId("seat-plan-title-input");
  await expect(page.getByTestId("create-seat-plan-button")).toBeDisabled();
  await page.getByRole("button", { name: "자리표 삭제: First plan" }).click();
  await page.getByRole("dialog", { name: "자리표 삭제" }).getByRole("button", { name: "삭제" }).click();

  await expect(titleInput).toBeFocused();
  await expect(page.locator("body")).not.toBeFocused();
  await expect(page.getByTestId("create-seat-plan-button")).toBeDisabled();
});

test("persistence warning retains failed critical deletes until retry succeeds", async ({ page }, testInfo) => {
  await seedWorkspaceWithBlockedPersistence(page);
  await page.goto("/manage");

  const warning = page.getByTestId("persistence-warning");
  await expect(warning).toBeVisible();
  await expect(warning).toContainText("저장 공간");
  await warning.getByRole("button", { name: "백업" }).click();
  if (testInfo.project.name === "mobile-chromium") {
    await expect(page.getByTestId("manage-section-backup")).toBeVisible();
  }

  if (testInfo.project.name === "mobile-chromium") {
    await page.getByRole("navigation", { name: "관리 섹션" }).getByRole("button", { name: "학생" }).click();
  }
  const studentPanel = page.getByTestId("manage-section-students");
  await studentPanel.getByRole("button", { name: deleteButtonPattern }).first().click();
  const deleteDialog = page.getByRole("dialog", { name: "삭제" });
  await deleteDialog.getByRole("button", { name: "삭제" }).click();

  await expect(deleteDialog).toBeVisible();
  await expect(studentPanel.getByText("Kim", { exact: true })).toBeVisible();
  await expect(page.getByText("현재 데이터를 저장하지 못해 이 작업을 적용하지 않았습니다.")).toBeVisible();
  await deleteDialog.getByRole("button", { name: "취소" }).click();
  await expect(deleteDialog).toHaveCount(0);
  await warning.getByRole("button", { name: "다시 시도" }).click();
  await expect(warning).toBeVisible();

  await page.evaluate(() => {
    (window as Window & { __releaseAppDataPersistence: () => void }).__releaseAppDataPersistence();
  });
  await warning.getByRole("button", { name: "다시 시도" }).click();
  await expect(warning).toHaveCount(0);
  await expect(page.getByRole("status")).toContainText("저장");

  await studentPanel.getByRole("button", { name: deleteButtonPattern }).first().click();
  await deleteDialog.getByRole("button", { name: "삭제" }).click();
  await expect(deleteDialog).toHaveCount(0);
  await expect(studentPanel.getByText("Kim", { exact: true })).toHaveCount(0);
});
