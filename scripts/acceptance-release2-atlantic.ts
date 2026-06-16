import { loadEnvFile } from "node:process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import {
  createPublicClient,
  createWalletClient,
  http,
  keccak256,
  parseEther,
  toBytes,
  type Hash,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

import { agentRegistryAbi, reputationRegistryAbi } from "../packages/sdk/src/abis.js";
import {
  decryptArtifact,
  encryptArtifact,
  WalrusTestnetClient,
} from "../packages/storage/src/index.js";
import {
  parseRelease2DeploymentManifest,
  pharosAtlantic,
} from "../packages/deployment/src/index.js";

try {
  loadEnvFile(".env");
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
}

const privateKey = process.env.PHAROS_DEPLOYER_PRIVATE_KEY as Hash | undefined;
if (!privateKey || !/^0x[0-9a-fA-F]{64}$/.test(privateKey)) {
  throw new Error("PHAROS_DEPLOYER_PRIVATE_KEY must be a 32-byte hex private key");
}

const manifest = parseRelease2DeploymentManifest(
  JSON.parse(readFileSync(resolve("deployments/atlantic-release2.json"), "utf8")),
);
const account = privateKeyToAccount(privateKey);
const nextAccount = privateKeyToAccount(generatePrivateKey());
const transport = http(undefined, { retryCount: 8, retryDelay: 2_000 });
const publicClient = createPublicClient({
  chain: pharosAtlantic,
  pollingInterval: 4_000,
  transport,
});
const wallet = createWalletClient({ account, chain: pharosAtlantic, transport });
const nextWallet = createWalletClient({
  account: nextAccount,
  chain: pharosAtlantic,
  transport,
});
const pause = () => new Promise((resolvePause) => setTimeout(resolvePause, 2_000));
const write = async (
  client: typeof wallet,
  address: `0x${string}`,
  abi: readonly unknown[],
  functionName: string,
  args: readonly unknown[],
) => {
  const hash = await client.writeContract({
    account: client.account!,
    address,
    abi,
    functionName,
    args,
    chain: client.chain,
  } as never);
  await publicClient.waitForTransactionReceipt({ hash });
  await pause();
};

const suffix = Date.now().toString();
const agentId = keccak256(toBytes(`release2-agent-${suffix}`));
const metadataHash = keccak256(toBytes(`release2-metadata-${suffix}`));
const endpointHash = keccak256(toBytes(manifest.services.workerUrl));
const capability = keccak256(toBytes("x402.escrow.v1"));

await write(wallet, manifest.release2.agents, agentRegistryAbi, "register", [
  agentId,
  metadataHash,
  endpointHash,
  [capability],
]);
await write(wallet, manifest.release2.agents, agentRegistryAbi, "proposeOperator", [
  agentId,
  nextAccount.address,
]);
const fundingHash = await wallet.sendTransaction({
  account,
  chain: pharosAtlantic,
  to: nextAccount.address,
  value: parseEther("0.002"),
});
await publicClient.waitForTransactionReceipt({ hash: fundingHash });
await pause();
await write(nextWallet, manifest.release2.agents, agentRegistryAbi, "acceptOperator", [
  agentId,
]);
await write(nextWallet, manifest.release2.agents, agentRegistryAbi, "proposeOperator", [
  agentId,
  account.address,
]);
await write(wallet, manifest.release2.agents, agentRegistryAbi, "acceptOperator", [agentId]);

const release1AcceptanceJob =
  "0xd68745756dda19f7241bea23cf0a6fcf929a20535d396015890b33a4fc5a4d64" as Hash;
await write(
  wallet,
  manifest.release2.reputation,
  reputationRegistryAbi,
  "recordContribution",
  [release1AcceptanceJob, account.address, true, false, 42n],
);

const artifactKey = crypto.getRandomValues(new Uint8Array(32));
const plaintext = new TextEncoder().encode(`Release 2 acceptance ${suffix}`);
const encrypted = await encryptArtifact(plaintext, artifactKey);
const walrus = new WalrusTestnetClient({
  publishers: [manifest.services.walrus.publisherUrl],
  aggregators: [manifest.services.walrus.aggregatorUrl],
});
const artifact = await walrus.upload(encrypted);
const downloaded = await walrus.download(artifact.blobId);
const decrypted = await decryptArtifact(downloaded, artifactKey);
if (new TextDecoder().decode(decrypted) !== new TextDecoder().decode(plaintext)) {
  throw new Error("Walrus encrypted artifact round trip failed");
}

const challengeResponse = await fetch(`${manifest.services.workerUrl}/v1/x402/challenge`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ resource: "/v1/protected/job", termsHash: metadataHash }),
});
if (challengeResponse.status !== 402) throw new Error("Gateway did not issue HTTP 402");
const issued = (await challengeResponse.json()) as {
  challenge: unknown;
  challengeHash: Hash;
};
const protectedResponse = await fetch(`${manifest.services.workerUrl}/v1/protected/job`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(issued),
});
if (!protectedResponse.ok) throw new Error("Gateway did not authorize protected resource");
const replayResponse = await fetch(`${manifest.services.workerUrl}/v1/protected/job`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(issued),
});
if (replayResponse.status !== 401) throw new Error("Gateway accepted replayed challenge");

console.log(
  JSON.stringify({
    agentId,
    operator: account.address,
    artifact,
    x402ReplayStatus: replayResponse.status,
  }),
);
