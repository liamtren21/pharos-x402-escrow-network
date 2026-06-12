import { network } from "hardhat";
import { getAddress, keccak256, toBytes } from "viem";
import { describe, expect, it } from "vitest";

import ProtocolCore from "../../contracts/ignition/modules/ProtocolCore.js";

describe("ProtocolCore deployment", () => {
  it("configures one service wallet as treasury and direct-hire worker", async () => {
    const { ignition, viem } = await network.create();
    const [serviceWallet] = await viem.getWalletClients();

    const { manager, assignment } = await ignition.deploy(ProtocolCore, {
      parameters: {
        ProtocolCore: {
          serviceWallet: serviceWallet.account.address,
          expectedArtifactHash: keccak256(toBytes("local-integration-artifact")),
        },
      },
    });

    expect(getAddress(await manager.read.treasury())).toBe(
      getAddress(serviceWallet.account.address),
    );
    expect(getAddress(await assignment.read.selectedWorker())).toBe(
      getAddress(serviceWallet.account.address),
    );
  });
});
