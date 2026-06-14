import { pathToFileURL } from "node:url";
import { loadEnvFile } from "node:process";

import {
  runRelease3AAcceptance,
  stringifyRelease3AAcceptanceReport,
} from "../packages/deployment/src/index.js";

try {
  loadEnvFile(".env");
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
}

export async function main(): Promise<void> {
  const report = await runRelease3AAcceptance(process.env, process.argv.slice(2));
  console.log(stringifyRelease3AAcceptanceReport(report));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(message);
    process.exitCode = 1;
  });
}
