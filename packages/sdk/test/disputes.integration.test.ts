import { hashJobTerms, type JobTerms } from "@pharos-escrow/protocol";
import { network } from "hardhat";
import { keccak256, parseEther } from "viem";
import { describe, expect, it } from "vitest";

import { createEscrowClient, type ModuleSet } from "../src/index.js";

const resultHash = keccak256(new TextEncoder().encode("disputed-result"));
const proof = "0x1234" as const;
const proofHash = keccak256(proof);
const claimHash = keccak256(new TextEncoder().encode("client-claim"));
const initialEvidenceHash = keccak256(new TextEncoder().encode("initial-evidence"));
const latestEvidenceHash = keccak256(new TextEncoder().encode("latest-evidence"));
const rulingHash = keccak256(new TextEncoder().encode("split-ruling"));

describe("dispute SDK vertical slice", () => {
  it("opens, rules, resolves, reconciles balances, and verifies receipt commitments", async () => {
    const { viem } = await network.create();
    const publicClient = await viem.getPublicClient();
    const [, treasury, client, worker, arbitrator, relayer] = await viem.getWalletClients();

    const manager = await viem.deployContract("JobManager", [treasury.account.address]);
    const registryAddress = await manager.read.registry();
    const vaultAddress = await manager.read.vault();
    const receiptsAddress = await manager.read.receipts();
    const token = await viem.deployContract("MockERC20");
    const assignment = await viem.deployContract("DirectHireAssignment", [
      worker.account.address,
    ]);
    const payment = await viem.deployContract("FixedPayment");
    const verifier = await viem.deployContract("StaticContentVerifier", [resultHash]);
    const dispute = await viem.deployContract("MultisigDispute", [
      arbitrator.account.address,
    ]);
    const bond = await viem.deployContract("FlatBond", [500, 250]);
    const fee = await viem.deployContract("FlatFee");

    await token.write.mint([client.account.address, parseEther("1050")]);
    await token.write.mint([worker.account.address, parseEther("25")]);
    await token.write.approve([vaultAddress, parseEther("1050")], {
      account: client.account,
    });
    await token.write.approve([vaultAddress, parseEther("25")], {
      account: worker.account,
    });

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
        blobId: "walrus-dispute-spec",
        contentHash: keccak256(new TextEncoder().encode("dispute-spec")),
        schema: "pharos.audit.spec.v1",
        accessPolicyHash: keccak256(new TextEncoder().encode("client-worker")),
      },
    };
    const deadline = Number(block.timestamp + 3_600n);
    const signature = await client.signTypedData({
      domain: {
        name: "Pharos x402 Escrow Network",
        version: "1",
        chainId: await publicClient.getChainId(),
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
      message: {
        client: client.account.address,
        termsHash: hashJobTerms(terms),
        nonce: 0n,
        deadline: BigInt(deadline),
      },
    });

    const addresses = {
      manager: manager.address,
      registry: registryAddress,
      receipts: receiptsAddress,
      dispute: dispute.address,
    };
    const clientSdk = createEscrowClient(publicClient, client, addresses);
    const workerSdk = createEscrowClient(publicClient, worker, addresses);
    const arbitratorSdk = createEscrowClient(publicClient, arbitrator, addresses);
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
    await workerSdk.jobs.submit(jobId, resultHash, proof);
    await relayerSdk.jobs.verify(jobId);
    await clientSdk.disputes.open(jobId, {
      claimHash,
      evidenceHash: initialEvidenceHash,
      evidenceURI: "walrus://evidence/initial",
    });
    await workerSdk.disputes.addEvidence(
      jobId,
      latestEvidenceHash,
      "walrus://evidence/latest",
    );

    const opened = await clientSdk.disputes.get(jobId);
    expect(opened).toMatchObject({
      claimHash,
      evidenceHash: latestEvidenceHash,
      evidenceURI: "walrus://evidence/latest",
      resolved: false,
    });
    expect(opened.openedBy.toLowerCase()).toBe(client.account.address.toLowerCase());
    expect(opened.openedAt).toBeTypeOf("bigint");
    expect(opened.resolutionDeadline).toBeGreaterThan(opened.openedAt);

    await arbitratorSdk.disputes.submitRuling(jobId, {
      clientAwardBps: 6_000,
      workerAwardBps: 4_000,
      clientBondSlashBps: 1_000,
      workerBondSlashBps: 2_000,
      rulingHash,
    });
    await relayerSdk.disputes.resolve(jobId);

    expect((await clientSdk.disputes.get(jobId)).resolved).toBe(true);
    expect((await clientSdk.jobs.get(jobId)).state).toBe(8);
    expect(await token.read.balanceOf([client.account.address])).toBe(parseEther("650"));
    expect(await token.read.balanceOf([worker.account.address])).toBe(parseEther("421"));
    expect(await token.read.balanceOf([treasury.account.address])).toBe(parseEther("4"));
    expect(await token.read.balanceOf([vaultAddress])).toBe(0n);

    const receipt = await clientSdk.receipts.get(jobId);
    expect(receipt.jobId).toBe(jobId);
    expect(receipt.terminalState).toBe(8);
    expect(receipt.paymentAmount).toBe(parseEther("1000"));
    expect(receipt.treasuryFee).toBe(parseEther("4"));
    expect(receipt.clientBond).toBe(parseEther("50"));
    expect(receipt.workerBond).toBe(parseEther("25"));
    expect(receipt.resultHash).toBe(resultHash);
    expect(receipt.evidenceHash).toBe(proofHash);
    expect(receipt.timestamp).toBeGreaterThan(0n);
    expect(receipt.disputeClaimHash).toBe(claimHash);
    expect(receipt.disputeEvidenceHash).toBe(latestEvidenceHash);
    expect(receipt.rulingHash).toBe(rulingHash);
    expect(receipt.settlementHash).not.toBe(`0x${"00".repeat(32)}`);
    expect(await clientSdk.receipts.verifyHash(jobId)).toBe(true);
  }, 60_000);
});
