import { describe, expect, it } from "vitest";

import { parseStudentImport } from "./student-import";

describe("parseStudentImport", () => {
  it("trims Korean and English gender rows into student drafts", () => {
    expect(
      parseStudentImport("  김민준 , 남  \n이서연,여\nAlex, male\nJamie, female "),
    ).toEqual({
      valid: [
        { name: "김민준", gender: "male" },
        { name: "이서연", gender: "female" },
        { name: "Alex", gender: "male" },
        { name: "Jamie", gender: "female" },
      ],
      errors: [],
    });
  });

  it("keeps valid rows while reporting blank names and unknown gender tokens by row", () => {
    expect(parseStudentImport("Kim,male\n,여\nLee,unknown\n\n Park , female")).toEqual({
      valid: [
        { name: "Kim", gender: "male" },
        { name: "Park", gender: "female" },
      ],
      errors: [
        { row: 2, code: "blank-name" },
        { row: 3, code: "unknown-gender", value: "unknown" },
        { row: 4, code: "blank-row" },
      ],
    });
  });
});
