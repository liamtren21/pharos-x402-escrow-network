import { hashJobTerms, type JobTerms } from "@pharos-escrow/protocol";
import { createEscrowClient, type ModuleSet } from "@pharos-escrow/sdk";
import { network } from "hardhat";
import {
  formatEther,
  keccak256,
  parseEther,
} from "viem";

const { viem } = await network.create();
const publicClient = await viem.getPublicClient();
const [, treasury, client, worker, relayer] = await viem.getWalletClients();
const resultHash = keccak256(new TextEncoder().encode("pharos-direct-hire-result"));

const manager = await viem.deployContract("JobManager", [treasury.account.address]);
const registry = await manager.read.registry();
const vault = await manager.read.vault();
const receipts = await manager.read.receipts();
const token = await viem.deployContract("MockERC20");
const assignment = await viem.deployContract("DirectHireAssignment", [worker.account.address]);
const payment = await viem.deployContract("FixedPayment");
const verifier = await viem.deployContract("StaticContentVerifier", [resultHash]);
const dispute = await viem.deployContract("DesignatedDispute");
const bond = await viem.deployContract("FlatBond", [500, 250]);
const fee = await viem.deployContract("FlatFee");

await token.write.mint([client.account.address, parseEther("1050")]);
await token.write.mint([worker.account.address, parseEther("25")]);
await token.write.approve([vault, parseEther("1050")], { account: client.account });
await token.write.approve([vault, parseEther("25")], { account: worker.account });

const block = await publicClient.getBlock();
const terms: JobTerms = {
  schema: "pharos.escrow.job.v1",
  jobType: "digital.audit.v1",
  verificationMethod: "content.audit.v1",
  paymentToken: token.address,
  paymentAmount: parseEther("1000"),
  clientBond: parseEther("50"),
  workerBond: parseEther("25"),
  workDeadline: Number(block.timestamp + 86_400n),
  challengeDeadlineSeconds: 3_600,
  spec: {
    blobId: "walrus-demo-blob",
    contentHash: keccak256(new TextEncoder().encode("demo-audit-spec")),
    schema: "pharos.audit.spec.v1",
    accessPolicyHash: keccak256(new TextEncoder().encode("client-worker")),
  },
};
const termsHash = hashJobTerms(terms);
const chainId = await publicClient.getChainId();
const deadline = Number(block.timestamp + 3_600n);
const signature = await client.signTypedData({
  domain: {
    name: "Pharos x402 Escrow Network",
    version: "1",
    chainId,
    verifyingContract: manager.address,
  },
  types: {
    CreateJobIntent: [
      { name: "client", type: "address" },
      { name: "termsHash", type: "bytes32" },
      { name: "nonce", type: "uint256" },
      { name: "deadline", type: "uint64" },
    ],
  },
  primaryType: "CreateJobIntent",
  message: { client: client.account.address, termsHash, nonce: 0n, deadline: BigInt(deadline) },
});

const addresses = { manager: manager.address, registry, receipts };
const clientSdk = createEscrowClient(publicClient, client, addresses);
const workerSdk = createEscrowClient(publicClient, worker, addresses);
const relayerSdk = createEscrowClient(publicClient, relayer, addresses);
const jobId = await relayerSdk.jobs.create({
  terms,
  client: client.account.address,
  nonce: 0n,
  deadline,
  signature,
});

const modules: ModuleSet = {
  assignment: assignment.address,
  payment: payment.address,
  verifier: verifier.address,
  dispute: dispute.address,
  bond: bond.address,
  fee: fee.address,
};
await clientSdk.jobs.assignDirect(jobId, worker.account.address, modules);
await clientSdk.jobs.fund(jobId);
await workerSdk.jobs.acceptAssignment(jobId);
await workerSdk.jobs.start(jobId);
await workerSdk.jobs.submit(jobId, resultHash, "0x1234");
await relayerSdk.jobs.verify(jobId);
await clientSdk.jobs.acceptResult(jobId);

const receipt = await clientSdk.receipts.get(jobId);
console.log("Pharos x402 direct-hire demo settled");
console.log(`jobId: ${jobId}`);
console.log(`receiptHashVerified: ${await clientSdk.receipts.verifyHash(jobId)}`);
console.log(`workerBalance: ${formatEther(await token.read.balanceOf([worker.account.address]))}`);
console.log(`clientBalance: ${formatEther(await token.read.balanceOf([client.account.address]))}`);
console.log(`treasuryBalance: ${formatEther(await token.read.balanceOf([treasury.account.address]))}`);
console.log(`vaultBalance: ${formatEther(await token.read.balanceOf([vault]))}`);
console.log(`terminalState: ${receipt.terminalState}`);
