import { describe, expect, it, vi } from "vitest";

import {
  decryptArtifact,
  encryptArtifact,
  WalrusTestnetClient,
} from "../src/index.js";

const key = new Uint8Array(32).fill(7);
const plaintext = new TextEncoder().encode("private release 2 artifact");

describe("encrypted Walrus storage", () => {
  it("round-trips AES-256-GCM and detects ciphertext mutation", async () => {
    const encrypted = await encryptArtifact(plaintext, key);
    expect(await decryptArtifact(encrypted, key)).toEqual(plaintext);

    await expect(
      decryptArtifact({ ...encrypted, ciphertextHash: "0x00" }, key),
    ).rejects.toThrow(/ciphertext hash/i);
  });

  it("detects plaintext commitment mismatch and enforces payload bounds", async () => {
    const encrypted = await encryptArtifact(plaintext, key);
    await expect(
      decryptArtifact({ ...encrypted, plaintextHash: "0x00" }, key),
    ).rejects.toThrow(/plaintext hash/i);
    await expect(encryptArtifact(new Uint8Array(5), key, 4)).rejects.toThrow(/size bound/i);
  });

  it("retries publishers and fails over aggregators", async () => {
    const encrypted = await encryptArtifact(plaintext, key);
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("no", { status: 503 }))
      .mockResolvedValueOnce(
        Response.json({ newlyCreated: { blobObject: { blobId: "blob-1" } } }),
      )
      .mockResolvedValueOnce(new Response("no", { status: 503 }))
      .mockResolvedValueOnce(Response.json(encrypted));
    const client = new WalrusTestnetClient({
      publishers: ["https://publisher-one", "https://publisher-two"],
      aggregators: ["https://aggregator-one", "https://aggregator-two"],
      attempts: 1,
      fetch: request,
    });

    expect((await client.upload(encrypted)).blobId).toBe("blob-1");
    expect(await client.download("blob-1")).toEqual(encrypted);
    expect(request).toHaveBeenCalledTimes(4);
  });
});
