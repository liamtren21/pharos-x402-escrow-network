import type { Env } from "./env.js";
import { scheduledIndex } from "./indexer.js";
import { createRouter } from "./router.js";
import { SupabaseChallengeStore } from "./storage.js";

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return createRouter(new SupabaseChallengeStore(env))(request, env);
  },
  async scheduled(_controller: ScheduledController, env: Env): Promise<void> {
    await scheduledIndex(env);
  },
};
