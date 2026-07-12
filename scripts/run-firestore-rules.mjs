import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";

import { relayChildProcessResult } from "./child-process-result.mjs";

const openJdk21BinCandidates = [
  "/opt/homebrew/opt/openjdk@21/bin",
  "/usr/local/opt/openjdk@21/bin",
];
const env = { ...process.env };
const openJdk21Bin = openJdk21BinCandidates.find((candidate) => existsSync(candidate));

// Homebrew keeps OpenJDK keg-only on macOS; CI already supplies Java 21 on PATH.
if (process.platform === "darwin" && openJdk21Bin) {
  env.PATH = [openJdk21Bin, env.PATH].filter(Boolean).join(delimiter);
}

// Keep Firebase CLI's optional global update notifier out of test execution.
env.NO_UPDATE_NOTIFIER ??= "1";

// Firebase CLI also writes run metadata through configstore, so isolate it from user settings.
const firebaseConfigDirectory = mkdtempSync(join(tmpdir(), "class-random-seat-firebase-"));
env.XDG_CONFIG_HOME = firebaseConfigDirectory;

const firebaseCommand = process.platform === "win32" ? "firebase.cmd" : "firebase";
let result;
let cleanupError;

try {
  result = spawnSync(
    firebaseCommand,
    ["emulators:exec", "--only", "firestore", "vitest run --config vitest.rules.config.ts"],
    {
      cwd: process.cwd(),
      env,
      shell: process.platform === "win32",
      stdio: "inherit",
    },
  );
} finally {
  try {
    rmSync(firebaseConfigDirectory, { force: true, recursive: true });
  } catch (error) {
    cleanupError = error;
  }
}

if (cleanupError) {
  console.error(`Firestore Rules runner could not remove its temporary config: ${cleanupError.message}`);
  process.exit(1);
}

process.exit(relayChildProcessResult(result, { commandName: "Firestore Rules runner" }));
