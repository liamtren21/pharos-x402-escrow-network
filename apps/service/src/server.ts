import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

import type { Hash } from "viem";

import type { ServiceActions } from "./actions.js";
import { ApiError, asApiError, supportedActions, validateActionRequest } from "./validation.js";

type RequestHandler = (request: Request, clientIp?: string) => Promise<Response>;
interface ServerOptions {
  allowedOrigin?: string;
  apiToken?: string;
  rateLimitMax?: number;
  rateLimitWindowMs?: number;
  maxBodyBytes?: number;
}

const DEFAULT_MAX_BODY_BYTES = 64 * 1024;

function json(value: unknown, status = 200): Response {
  return Response.json(value, { status });
}

function corsResponse(response: Response, request: Request, allowedOrigin?: string): Response {
  if (!allowedOrigin || request.headers.get("origin") !== allowedOrigin) return response;
  const headers = new Headers(response.headers);
  headers.set("access-control-allow-origin", allowedOrigin);
  headers.set("vary", "Origin");
  return new Response(response.body, { status: response.status, headers });
}

async function requestBody(request: Request): Promise<Record<string, unknown>> {
  try {
    const body = await request.json();
    if (body === null || Array.isArray(body) || typeof body !== "object") throw new Error();
    return body as Record<string, unknown>;
  } catch {
    throw new ApiError(400, "INVALID_JSON", "Request body must be a JSON object");
  }
}

export function createRequestHandler(
  actions: ServiceActions,
  options: ServerOptions = {},
): RequestHandler {
  const rateLimit = new Map<string, { count: number; resetAt: number }>();
  return async (request, clientIp = "unknown") => {
    try {
      const origin = request.headers.get("origin");
      if (origin && origin !== options.allowedOrigin) {
        throw new ApiError(403, "CORS_ORIGIN_DENIED", "Browser origin is not allowed");
      }
      const url = new URL(request.url);
      if (request.method === "OPTIONS") {
        if (!origin || origin !== options.allowedOrigin) {
          throw new ApiError(403, "CORS_ORIGIN_DENIED", "Browser origin is not allowed");
        }
        const requestedMethod = request.headers.get("access-control-request-method");
        const requestedHeaders = (request.headers.get("access-control-request-headers") ?? "")
          .split(",")
          .map((header) => header.trim().toLowerCase())
          .filter(Boolean);
        if (
          !requestedMethod ||
          !["GET", "POST"].includes(requestedMethod.toUpperCase()) ||
          requestedHeaders.some((header) => !["content-type", "authorization"].includes(header))
        ) {
          throw new ApiError(403, "CORS_PREFLIGHT_DENIED", "Browser preflight requested unsupported access");
        }
        return new Response(null, {
          status: 204,
          headers: {
            "access-control-allow-origin": options.allowedOrigin,
            "access-control-allow-methods": "GET, POST, OPTIONS",
            "access-control-allow-headers": "Content-Type, Authorization",
            vary: "Origin",
          },
        });
      }
      if (request.method === "GET" && url.pathname === "/health") {
        return corsResponse(json(await actions.health()), request, options.allowedOrigin);
      }
      if (request.method !== "POST") throw new ApiError(404, "NOT_FOUND", "Endpoint not found");

      if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") ?? "")) {
        throw new ApiError(415, "UNSUPPORTED_MEDIA_TYPE", "POST requests require application/json");
      }
      if (!options.apiToken || request.headers.get("authorization") !== `Bearer ${options.apiToken}`) {
        throw new ApiError(401, "UNAUTHORIZED", "Valid bearer token required");
      }
      const now = Date.now();
      const key = `${clientIp}:${options.apiToken}`;
      const current = rateLimit.get(key);
      const max = options.rateLimitMax ?? 10;
      const windowMs = options.rateLimitWindowMs ?? 60_000;
      const entry = !current || current.resetAt <= now
        ? { count: 0, resetAt: now + windowMs }
        : current;
      if (entry.count >= max) {
        throw new ApiError(429, "RATE_LIMITED", "Too many service write requests");
      }
      entry.count += 1;
      rateLimit.set(key, entry);

      const body = await requestBody(request);
      if (url.pathname === "/jobs/create") {
        const context = validateActionRequest(body as unknown as import("./validation.js").ActionRequest, actions.configuredManager);
        if (context.action !== "create") throw new ApiError(400, "UNSUPPORTED_ACTION", "Request action does not match endpoint");
        return corsResponse(
          json({ ok: true, ...(await actions.create(body as unknown as import("./actions.js").CreateJobInput)) }, 201),
          request,
          options.allowedOrigin,
        );
      }

      const match = url.pathname.match(/^\/jobs\/([^/]+)\/([^/]+)$/);
      if (!match) throw new ApiError(404, "NOT_FOUND", "Endpoint not found");
      const endpointAction = match[2];
      if (!supportedActions.includes(endpointAction as never) || endpointAction === "create") {
        throw new ApiError(400, "UNSUPPORTED_ACTION", "Request action is not supported");
      }
      const context = validateActionRequest(
        { ...body, jobId: match[1] } as unknown as import("./validation.js").ActionRequest,
        actions.configuredManager,
      );
      if (context.action !== endpointAction || context.action === "create") {
        throw new ApiError(400, "UNSUPPORTED_ACTION", "Request action does not match endpoint");
      }
      return corsResponse(
        json({ ok: true, ...(await actions[context.action](context.jobId as Hash)) }),
        request,
        options.allowedOrigin,
      );
    } catch (error) {
      const safe = asApiError(error);
      return corsResponse(
        json({ ok: false, code: safe.code, message: safe.message }, safe.status),
        request,
        options.allowedOrigin,
      );
    }
  };
}

async function toWebRequest(
  request: IncomingMessage,
  maxBodyBytes: number,
): Promise<Request> {
  const contentLength = Number(request.headers["content-length"] ?? 0);
  if (contentLength > maxBodyBytes) {
    request.resume();
    throw new ApiError(413, "REQUEST_BODY_TOO_LARGE", `Request body must not exceed ${maxBodyBytes} bytes`);
  }

  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.byteLength;
    if (size > maxBodyBytes) {
      throw new ApiError(413, "REQUEST_BODY_TOO_LARGE", `Request body must not exceed ${maxBodyBytes} bytes`);
    }
    chunks.push(buffer);
  }
  return new Request(`http://${request.headers.host ?? "localhost"}${request.url ?? "/"}`, {
    method: request.method,
    headers: request.headers as HeadersInit,
    body: request.method === "GET" || request.method === "HEAD"
      ? undefined
      : Buffer.concat(chunks),
    duplex: "half",
  } as RequestInit);
}

async function sendWebResponse(response: Response, target: ServerResponse) {
  target.statusCode = response.status;
  response.headers.forEach((value, name) => target.setHeader(name, value));
  target.end(Buffer.from(await response.arrayBuffer()));
}

export function createHttpServer(actions: ServiceActions, options: ServerOptions = {}) {
  const handler = createRequestHandler(actions, options);
  const maxBodyBytes = options.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES;
  return createServer(async (request, response) => {
    try {
      await sendWebResponse(
        await handler(await toWebRequest(request, maxBodyBytes), request.socket.remoteAddress),
        response,
      );
    } catch (error) {
      const safe = asApiError(error);
      const allowedOrigin = options.allowedOrigin;
      const headers = allowedOrigin && request.headers.origin === allowedOrigin
        ? { "access-control-allow-origin": allowedOrigin, vary: "Origin" }
        : undefined;
      await sendWebResponse(
        Response.json(
          { ok: false, code: safe.code, message: safe.message },
          { status: safe.status, headers },
        ),
        response,
      );
    }
  });
}
