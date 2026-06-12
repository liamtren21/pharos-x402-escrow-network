import { describe, expect, it } from "vitest";

import { ApiError, validateActionRequest } from "../src/validation.js";

const manager = "0x2222222222222222222222222222222222222222";
const jobId = `0x${"12".repeat(32)}`;

describe("validateActionRequest", () => {
  it.each([
    [{ chainId: 1, manager, action: "accept", jobId }, "INVALID_CHAIN"],
    [
      {
        chainId: 688689,
        manager: "0x3333333333333333333333333333333333333333",
        action: "accept",
        jobId,
      },
      "INVALID_MANAGER",
    ],
    [{ chainId: 688689, manager, action: "accept", jobId: "bad" }, "INVALID_JOB_ID"],
    [{ chainId: 688689, manager, action: "delete", jobId }, "UNSUPPORTED_ACTION"],
  ])("rejects invalid request context", (input, code) => {
    expect(() => validateActionRequest(input, manager)).toThrow(
      expect.objectContaining<ApiError>({ code }),
    );
  });
});
