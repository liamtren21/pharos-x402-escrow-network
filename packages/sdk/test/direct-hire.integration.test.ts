import { hashJobTerms, type JobTerms } from "@pharos-escrow/protocol";
import { network } from "hardhat";
import {
  keccak256,
  parseEther,
} from "viem";
import { describe, expect, it } from "vitest";

import { createEscrowClient, type ModuleSet } from "../src/index.js";

const resultHash = keccak256(new TextEncoder().encode("expected-result"));

describe("direct-hire vertical slice", () => {
  it("deploys, settles, reconciles balances, and verifies the receipt", async () => {
    const { viem } = await network.create();
    const publicClient = await viem.getPublicClient();
    const [deployer, treasury, client, worker, relayer] = await viem.getWalletClients();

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
    const dispute = await viem.deployContract("DesignatedDispute");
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
        blobId: "walrus-demo-blob",
        contentHash: keccak256(new TextEncoder().encode("audit-spec")),
        schema: "pharos.audit.spec.v1",
        accessPolicyHash: keccak256(new TextEncoder().encode("client-worker")),
      },
    };
    const termsHash = hashJobTerms(terms);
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
        termsHash,
        nonce: 0n,
        deadline: BigInt(deadline),
      },
    });

    const addresses = {
      manager: manager.address,
      registry: registryAddress,
      receipts: receiptsAddress,
    };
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
    expect((await clientSdk.jobs.get(jobId)).client.toLowerCase()).toBe(
      client.account.address.toLowerCase(),
    );
    await clientSdk.jobs.assignDirect(jobId, worker.account.address, modules);
    await clientSdk.jobs.fund(jobId);
    await workerSdk.jobs.acceptAssignment(jobId);
    await workerSdk.jobs.start(jobId);
    await workerSdk.jobs.submit(jobId, resultHash, "0x1234");
    await relayerSdk.jobs.verify(jobId);
    await clientSdk.jobs.acceptResult(jobId);

    expect((await clientSdk.jobs.get(jobId)).state).toBe(8);
    expect(await token.read.balanceOf([worker.account.address])).toBe(parseEther("1015"));
    expect(await token.read.balanceOf([client.account.address])).toBe(parseEther("50"));
    expect(await token.read.balanceOf([treasury.account.address])).toBe(parseEther("10"));
    expect(await token.read.balanceOf([vaultAddress])).toBe(0n);
    expect(await clientSdk.receipts.verifyHash(jobId)).toBe(true);
    expect((await clientSdk.receipts.get(jobId)).resultHash).toBe(resultHash);
    expect(deployer.account.address).not.toBe(client.account.address);
  }, 60_000);
});
