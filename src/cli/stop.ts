import { readdirSync } from "node:fs";
import { join } from "node:path";
import { defaultConfigDir } from "../config/load";
import { killPriorPlayback } from "../hook/state";

export function runStopCommand(): number {
  const stateDir = join(defaultConfigDir(), "state");
  let killed = 0;
  let entries: string[];
  try {
    entries = readdirSync(stateDir);
  } catch {
    console.log("No active playback.");
    return 0;
  }
  for (const file of entries) {
    if (!file.endsWith(".playback.pid")) continue;
    const sessionId = file.slice(0, -".playback.pid".length);
    killPriorPlayback(stateDir, sessionId);
    killed += 1;
  }
  if (killed === 0) {
    console.log("No active playback.");
  } else {
    console.log(`Stopped ${killed} playback${killed === 1 ? "" : "s"}.`);
  }
  return 0;
}
