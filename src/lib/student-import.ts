import { Gender, StudentDraft } from "@/lib/types";

export type ImportRowError =
  | { row: number; code: "blank-row" }
  | { row: number; code: "blank-name" }
  | { row: number; code: "unknown-gender"; value: string };

export type StudentImportResult = {
  valid: StudentDraft[];
  errors: ImportRowError[];
};

const GENDER_TOKENS: Record<string, Gender> = {
  male: "male",
  "남": "male",
  "남자": "male",
  "남학생": "male",
  female: "female",
  "여": "female",
  "여자": "female",
  "여학생": "female",
};

export function parseStudentImport(input: string): StudentImportResult {
  const valid: StudentDraft[] = [];
  const errors: ImportRowError[] = [];

  input.split(/\r?\n/).forEach((sourceRow, index) => {
    const row = index + 1;

    if (!sourceRow.trim()) {
      errors.push({ row, code: "blank-row" });
      return;
    }

    const [rawName = "", rawGender = ""] = sourceRow.split(",", 2);
    const name = rawName.trim();
    const genderToken = rawGender.trim().toLowerCase();

    if (!name) {
      errors.push({ row, code: "blank-name" });
      return;
    }

    const gender = GENDER_TOKENS[genderToken];

    if (!gender) {
      errors.push({ row, code: "unknown-gender", value: rawGender.trim() });
      return;
    }

    valid.push({ name, gender });
  });

  return { valid, errors };
}
