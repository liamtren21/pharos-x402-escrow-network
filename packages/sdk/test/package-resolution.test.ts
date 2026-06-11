import { describe, expect, it } from "vitest";
import * as protocol from "@pharos-escrow/protocol";

describe("package resolution", () => {
  it("imports the built protocol package", () => {
    expect(protocol).toBeDefined();
  });
});
