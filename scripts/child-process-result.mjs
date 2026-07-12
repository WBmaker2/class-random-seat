// Windows cannot re-raise POSIX signals, so 128 is the documented runner fallback.
export const WINDOWS_SIGNAL_EXIT_CODE = 128;

/**
 * Convert a completed child-process result into the current runner's exit behavior.
 * Signal forwarding is injectable so tests never terminate the Vitest process.
 */
export function relayChildProcessResult(
  result,
  {
    commandName = "Child process",
    kill = process.kill,
    platform = process.platform,
    processId = process.pid,
    report = console.error,
  } = {},
) {
  if (!result) {
    report(`${commandName} ended without a status, signal, or error.`);
    return 1;
  }

  if (result.error) {
    report(`${commandName} failed to start: ${result.error.message}`);
    return 1;
  }

  if (typeof result.status === "number") {
    return result.status;
  }

  if (result.signal) {
    if (platform === "win32") {
      report(
        `${commandName} ended from ${result.signal}; Windows cannot relay that signal, exiting ${WINDOWS_SIGNAL_EXIT_CODE}.`,
      );
      return WINDOWS_SIGNAL_EXIT_CODE;
    }

    report(`${commandName} ended from ${result.signal}; relaying the signal to this process.`);
    try {
      kill(processId, result.signal);
    } catch (error) {
      report(`${commandName} signal relay failed: ${error.message}`);
    }
    // A real process.kill above does not return. This is only reached by a mocked or failed relay.
    return 1;
  }

  report(`${commandName} ended without a status, signal, or error.`);
  return 1;
}
