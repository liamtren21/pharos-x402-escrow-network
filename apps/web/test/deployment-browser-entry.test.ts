import { describe, expect, it } from "vitest";

import {
  ATLANTIC_CHAIN_ID,
  ATLANTIC_EXPLORER_URL,
  pharosAtlantic,
} from "@pharos-escrow/deployment/atlantic";

describe("browser-safe deployment entry", () => {
  it("exports Atlantic chain configuration without server helpers", () => {
    expect(ATLANTIC_CHAIN_ID).toBe(688689);
    expect(ATLANTIC_EXPLORER_URL).toMatch(/^https:\/\//);
    expect(pharosAtlantic.id).toBe(ATLANTIC_CHAIN_ID);
  });
});
