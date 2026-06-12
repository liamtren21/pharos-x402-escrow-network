import { loadEnvFile } from "node:process";

import { isHash } from "viem";

import { createServiceActions } from "./actions.js";
import { createViemBackend } from "./backend.js";
import { loadServiceConfig } from "./config.js";
import { createHttpServer } from "./server.js";

try {
  loadEnvFile(".env");
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
}

const config = loadServiceConfig(process.env);
const privateKey = process.env.PHAROS_DEPLOYER_PRIVATE_KEY;
if (!privateKey || !isHash(privateKey)) throw new Error("PHAROS_DEPLOYER_PRIVATE_KEY is required");
const backend = createViemBackend(config, privateKey);
await backend.assertReady?.();
createHttpServer(createServiceActions(config, backend), {
  allowedOrigin: config.allowedOrigin,
  apiToken: config.apiToken,
  rateLimitMax: config.rateLimitMax,
  rateLimitWindowMs: config.rateLimitWindowMs,
}).listen(config.port, () => {
  console.log(`Pharos Atlantic service listening on port ${config.port}`);
});
