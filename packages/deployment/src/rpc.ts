export interface RpcRetryOptions {
  maxAttempts?: number;
  baseDelayMs?: number;
  sleep?: (milliseconds: number) => Promise<void>;
}

export interface RpcSequenceOptions {
  spacingMs?: number;
  sleep?: (milliseconds: number) => Promise<void>;
}

export interface RateLimitedFetchOptions extends RpcRetryOptions {
  fetchFn?: typeof fetch;
  spacingMs?: number;
}

const defaultSleep = (milliseconds: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

function isPublicRpcRateLimit(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /cu limit exceeded|request too fast per second/i.test(message);
}

function responseContainsRateLimit(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(responseContainsRateLimit);
  if (value === null || typeof value !== "object") return false;
  const error = (value as { error?: { message?: unknown } }).error;
  return typeof error?.message === "string" && isPublicRpcRateLimit(error.message);
}

export async function retryRateLimitedRpc<T>(
  request: () => Promise<T>,
  options: RpcRetryOptions = {},
): Promise<T> {
  const maxAttempts = options.maxAttempts ?? 6;
  const baseDelayMs = options.baseDelayMs ?? 1_500;
  const sleep = options.sleep ?? defaultSleep;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await request();
    } catch (error) {
      if (!isPublicRpcRateLimit(error) || attempt === maxAttempts) throw error;
      await sleep(baseDelayMs * attempt);
    }
  }

  throw new Error("RPC retry attempts exhausted");
}

export async function mapRpcSequentially<T, R>(
  values: readonly T[],
  mapper: (value: T, index: number) => Promise<R>,
  options: RpcSequenceOptions = {},
): Promise<R[]> {
  const spacingMs = options.spacingMs ?? 1_200;
  const sleep = options.sleep ?? defaultSleep;
  const results: R[] = [];

  for (let index = 0; index < values.length; index += 1) {
    if (index > 0 && spacingMs > 0) await sleep(spacingMs);
    results.push(await mapper(values[index], index));
  }

  return results;
}

export function createRateLimitedFetch(
  options: RateLimitedFetchOptions = {},
): typeof fetch {
  const fetchFn = options.fetchFn ?? fetch;
  const sleep = options.sleep ?? defaultSleep;
  const spacingMs = options.spacingMs ?? 1_200;
  const maxAttempts = options.maxAttempts ?? 6;
  const baseDelayMs = options.baseDelayMs ?? 1_500;
  let queue = Promise.resolve();
  let lastRequestAt = 0;

  return async (input, init) => {
    let releaseQueue!: () => void;
    const previous = queue;
    queue = new Promise<void>((resolve) => {
      releaseQueue = resolve;
    });
    await previous;

    try {
      for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        const waitForSpacing = Math.max(
          0,
          spacingMs - (Date.now() - lastRequestAt),
        );
        if (waitForSpacing > 0) await sleep(waitForSpacing);

        lastRequestAt = Date.now();
        const response = await fetchFn(input, init);
        const payload = await response
          .clone()
          .json()
          .catch(() => undefined);
        if (!responseContainsRateLimit(payload) || attempt === maxAttempts) {
          return response;
        }
        await sleep(baseDelayMs * attempt);
      }
    } finally {
      releaseQueue();
    }

    throw new Error("RPC fetch retry attempts exhausted");
  };
}
