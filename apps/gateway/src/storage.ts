import type { Env } from "./env.js";
import type { ChallengeStore, StoredChallenge } from "./x402.js";

export const supabaseHeaders = (env: Env, schema = "private"): HeadersInit => {
  const credential = env.SUPABASE_SERVICE_ROLE_KEY.trim();
  return {
    apikey: credential,
    authorization: `Bearer ${credential}`,
    "content-type": "application/json",
    "content-profile": schema,
    "accept-profile": schema,
  };
};

const supabaseUrl = (
  env: Env,
  path: string,
  query: Record<string, string | number | boolean | undefined> = {},
  schema = "public",
): URL => {
  const url = new URL(`${env.SUPABASE_URL}/rest/v1/${path}`);
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined) continue;
    url.searchParams.set(key, String(value));
  }
  return url;
};

export async function supabaseJson<T>(
  env: Env,
  path: string,
  query: Record<string, string | number | boolean | undefined> = {},
  schema = "public",
): Promise<T> {
  const response = await fetch(supabaseUrl(env, path, query, schema), {
    headers: supabaseHeaders(env, schema),
  });
  if (!response.ok) {
    throw new Error(`Supabase ${path} read failed: ${response.status}`);
  }
  return (await response.json()) as T;
}

export class SupabaseChallengeStore implements ChallengeStore {
  constructor(private readonly env: Env) {}

  async create(value: StoredChallenge): Promise<void> {
    const response = await fetch(`${this.env.SUPABASE_URL}/rest/v1/x402_challenges`, {
      method: "POST",
      headers: supabaseHeaders(this.env),
      body: JSON.stringify({
        nonce: value.challenge.nonce,
        challenge_hash: value.challengeHash,
        resource: value.challenge.resource,
        payload: value.challenge,
        expires_at: new Date(value.challenge.expiresAt * 1000).toISOString(),
      }),
    });
    if (!response.ok) throw new Error(`Supabase challenge create failed: ${response.status}`);
  }

  async get(nonce: `0x${string}`): Promise<StoredChallenge | undefined> {
    const response = await fetch(
      `${this.env.SUPABASE_URL}/rest/v1/x402_challenges?nonce=eq.${nonce}&select=*`,
      { headers: supabaseHeaders(this.env) },
    );
    if (!response.ok) throw new Error(`Supabase challenge read failed: ${response.status}`);
    const rows = (await response.json()) as Array<{
      payload: StoredChallenge["challenge"];
      challenge_hash: `0x${string}`;
      consumed_at: string | null;
    }>;
    if (!rows[0]) return undefined;
    return {
      challenge: rows[0].payload,
      challengeHash: rows[0].challenge_hash,
      consumed: rows[0].consumed_at !== null,
    };
  }

  async consume(nonce: `0x${string}`): Promise<boolean> {
    const response = await fetch(
      `${this.env.SUPABASE_URL}/rest/v1/x402_challenges?nonce=eq.${nonce}&consumed_at=is.null`,
      {
        method: "PATCH",
        headers: { ...supabaseHeaders(this.env), prefer: "return=representation" },
        body: JSON.stringify({ consumed_at: new Date().toISOString() }),
      },
    );
    if (!response.ok) return false;
    return ((await response.json()) as unknown[]).length === 1;
  }
}

export async function publicProjection(
  env: Env,
  view: string,
  query: Record<string, string | number | boolean | undefined> = {},
): Promise<Response> {
  return fetch(supabaseUrl(env, view, { select: "*", ...query }, "public"), {
    headers: supabaseHeaders(env, "public"),
  });
}
