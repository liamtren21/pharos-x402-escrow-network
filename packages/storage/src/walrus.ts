import type { ArtifactReference, EncryptedArtifact } from "./types.js";

export interface WalrusOptions {
  publishers: string[];
  aggregators: string[];
  fetch?: typeof fetch;
  attempts?: number;
}

const blobIdFromResponse = (value: unknown): string | undefined => {
  const response = value as {
    newlyCreated?: { blobObject?: { blobId?: string } };
    alreadyCertified?: { blobId?: string };
  };
  return response.newlyCreated?.blobObject?.blobId ?? response.alreadyCertified?.blobId;
};

export class WalrusTestnetClient {
  private readonly request: typeof fetch;
  private readonly attempts: number;

  constructor(private readonly options: WalrusOptions) {
    if (options.publishers.length === 0 || options.aggregators.length === 0) {
      throw new Error("Walrus providers are required");
    }
    this.request = options.fetch ?? fetch;
    this.attempts = options.attempts ?? 2;
  }

  async upload(artifact: EncryptedArtifact): Promise<ArtifactReference> {
    const body = new TextEncoder().encode(JSON.stringify(artifact));
    const response = await this.tryProviders(this.options.publishers, (provider) =>
      this.request(`${provider}/v1/blobs`, { method: "PUT", body }),
    );
    const blobId = blobIdFromResponse(await response.json());
    if (!blobId) throw new Error("Walrus publisher returned no blob ID");
    return {
      network: "testnet",
      blobId,
      plaintextHash: artifact.plaintextHash,
      ciphertextHash: artifact.ciphertextHash,
      encryption: "AES-256-GCM",
      sizeBytes: body.byteLength,
    };
  }

  async download(blobId: string): Promise<EncryptedArtifact> {
    const response = await this.tryProviders(this.options.aggregators, (provider) =>
      this.request(`${provider}/v1/blobs/${encodeURIComponent(blobId)}`),
    );
    return (await response.json()) as EncryptedArtifact;
  }

  private async tryProviders(
    providers: string[],
    request: (provider: string) => Promise<Response>,
  ): Promise<Response> {
    let lastError: unknown;
    for (let attempt = 0; attempt < this.attempts; attempt++) {
      for (const provider of providers) {
        try {
          const response = await request(provider.replace(/\/$/, ""));
          if (response.ok) return response;
          lastError = new Error(`Walrus provider returned HTTP ${response.status}`);
        } catch (error) {
          lastError = error;
        }
      }
    }
    throw lastError instanceof Error ? lastError : new Error("Walrus request failed");
  }
}
