import { spawnSync } from "node:child_process";

import { relayChildProcessResult } from "./child-process-result.mjs";

const playwrightCommand = process.platform === "win32" ? "playwright.cmd" : "playwright";
const result = spawnSync(playwrightCommand, ["test"], {
  cwd: process.cwd(),
  env: {
    ...process.env,
    PLAYWRIGHT_SKIP_BUILD: "1",
  },
  shell: process.platform === "win32",
  stdio: "inherit",
});

process.exit(relayChildProcessResult(result, { commandName: "Canonical smoke runner" }));
