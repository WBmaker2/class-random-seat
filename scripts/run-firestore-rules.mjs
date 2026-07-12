import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";

const homebrewOpenJdk21Bin = "/opt/homebrew/opt/openjdk@21/bin";
const env = { ...process.env };

// Homebrew keeps OpenJDK keg-only on macOS; CI already supplies Java 21 on PATH.
if (process.platform === "darwin" && existsSync(homebrewOpenJdk21Bin)) {
  env.PATH = [homebrewOpenJdk21Bin, env.PATH].filter(Boolean).join(delimiter);
}

// Keep Firebase CLI's optional global update notifier out of test execution.
env.NO_UPDATE_NOTIFIER ??= "1";

// Firebase CLI also writes run metadata through configstore, so isolate it from user settings.
const firebaseConfigDirectory = mkdtempSync(join(tmpdir(), "class-random-seat-firebase-"));
env.XDG_CONFIG_HOME = firebaseConfigDirectory;

const firebaseCommand = process.platform === "win32" ? "firebase.cmd" : "firebase";
let result;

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
  rmSync(firebaseConfigDirectory, { force: true, recursive: true });
}

if (result.error) {
  console.error(`Unable to run Firestore rules tests: ${result.error.message}`);
  process.exit(1);
}

process.exit(result.status ?? 1);
