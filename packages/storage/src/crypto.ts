import type { EncryptedArtifact } from "./types.js";

export const MAX_ARTIFACT_BYTES = 10 * 1024 * 1024;

const encode = (value: Uint8Array): string =>
  Buffer.from(value).toString("base64url");
const decode = (value: string): Uint8Array =>
  new Uint8Array(Buffer.from(value, "base64url"));
const hex = (value: ArrayBuffer): `0x${string}` =>
  `0x${Buffer.from(value).toString("hex")}`;
const arrayBuffer = (value: Uint8Array): ArrayBuffer =>
  Uint8Array.from(value).buffer;

const digest = async (value: Uint8Array): Promise<`0x${string}`> =>
  hex(await crypto.subtle.digest("SHA-256", arrayBuffer(value)));

const importKey = async (key: Uint8Array): Promise<CryptoKey> => {
  if (key.byteLength !== 32) throw new Error("AES-256-GCM requires a 32-byte key");
  return crypto.subtle.importKey("raw", arrayBuffer(key), "AES-GCM", false, [
    "encrypt",
    "decrypt",
  ]);
};

export async function encryptArtifact(
  plaintext: Uint8Array,
  key: Uint8Array,
  maxBytes = MAX_ARTIFACT_BYTES,
): Promise<EncryptedArtifact> {
  if (plaintext.byteLength === 0 || plaintext.byteLength > maxBytes) {
    throw new Error("Artifact payload is outside the configured size bound");
  }
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv: arrayBuffer(iv) },
      await importKey(key),
      arrayBuffer(plaintext),
    ),
  );
  return {
    version: 1,
    algorithm: "AES-256-GCM",
    iv: encode(iv),
    plaintextHash: await digest(plaintext),
    ciphertextHash: await digest(ciphertext),
    ciphertext: encode(ciphertext),
  };
}

export async function decryptArtifact(
  artifact: EncryptedArtifact,
  key: Uint8Array,
): Promise<Uint8Array> {
  if (artifact.version !== 1 || artifact.algorithm !== "AES-256-GCM") {
    throw new Error("Unsupported encrypted artifact");
  }
  const ciphertext = decode(artifact.ciphertext);
  if ((await digest(ciphertext)) !== artifact.ciphertextHash) {
    throw new Error("Ciphertext hash mismatch");
  }
  const plaintext = new Uint8Array(
    await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: arrayBuffer(decode(artifact.iv)) },
      await importKey(key),
      arrayBuffer(ciphertext),
    ),
  );
  if ((await digest(plaintext)) !== artifact.plaintextHash) {
    throw new Error("Plaintext hash mismatch");
  }
  return plaintext;
}
