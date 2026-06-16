export interface EncryptedArtifact {
  version: 1;
  algorithm: "AES-256-GCM";
  iv: string;
  plaintextHash: `0x${string}`;
  ciphertextHash: `0x${string}`;
  ciphertext: string;
}

export interface ArtifactReference {
  network: "testnet";
  blobId: string;
  plaintextHash: `0x${string}`;
  ciphertextHash: `0x${string}`;
  encryption: "AES-256-GCM";
  sizeBytes: number;
}
