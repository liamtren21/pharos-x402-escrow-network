import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

import type { Hash } from "viem";

import type { ServiceActions } from "./actions.js";
import { ApiError, asApiError, supportedActions, validateActionRequest } from "./validation.js";

type RequestHandler = (request: Request) => Promise<Response>;

function json(value: unknown, status = 200): Response {
  return Response.json(value, { status });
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

export function createRequestHandler(actions: ServiceActions): RequestHandler {
  return async (request) => {
    try {
      const url = new URL(request.url);
      if (request.method === "GET" && url.pathname === "/health") return json(await actions.health());
      if (request.method !== "POST") throw new ApiError(404, "NOT_FOUND", "Endpoint not found");

      const body = await requestBody(request);
      if (url.pathname === "/jobs/create") {
        const context = validateActionRequest(body as unknown as import("./validation.js").ActionRequest, actions.configuredManager);
        if (context.action !== "create") throw new ApiError(400, "UNSUPPORTED_ACTION", "Request action does not match endpoint");
        return json({ ok: true, ...(await actions.create(body as unknown as import("./actions.js").CreateJobInput)) }, 201);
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
      return json({ ok: true, ...(await actions[context.action](context.jobId as Hash)) });
    } catch (error) {
      const safe = asApiError(error);
      return json({ ok: false, code: safe.code, message: safe.message }, safe.status);
    }
  };
}

function toWebRequest(request: IncomingMessage): Request {
  const chunks: Uint8Array[] = [];
  request.on("data", (chunk) => chunks.push(chunk));
  return new Request(`http://${request.headers.host ?? "localhost"}${request.url ?? "/"}`, {
    method: request.method,
    headers: request.headers as HeadersInit,
    body: request.method === "GET" || request.method === "HEAD"
      ? undefined
      : new ReadableStream({
          start(controller) {
            request.on("end", () => {
              for (const chunk of chunks) controller.enqueue(chunk);
              controller.close();
            });
          },
        }),
    duplex: "half",
  } as RequestInit);
}

async function sendWebResponse(response: Response, target: ServerResponse) {
  target.statusCode = response.status;
  response.headers.forEach((value, name) => target.setHeader(name, value));
  target.end(Buffer.from(await response.arrayBuffer()));
}

export function createHttpServer(actions: ServiceActions) {
  const handler = createRequestHandler(actions);
  return createServer(async (request, response) => {
    await sendWebResponse(await handler(toWebRequest(request)), response);
  });
}
