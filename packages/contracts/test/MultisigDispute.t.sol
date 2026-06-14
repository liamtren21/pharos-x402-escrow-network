// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";

import {JobTypes} from "../contracts/libraries/JobTypes.sol";
import {DesignatedDispute} from "../contracts/modules/DesignatedDispute.sol";

contract MultisigDisputeTest is Test {
    function test_RulingCarriesPaymentAndBondBps() public pure {
        JobTypes.DisputeRuling memory ruling = JobTypes.DisputeRuling({
            clientAwardBps: 6_000,
            workerAwardBps: 4_000,
            clientBondSlashBps: 1_000,
            workerBondSlashBps: 2_000,
            rulingHash: keccak256("ruling")
        });

        assertEq(uint256(ruling.clientAwardBps) + uint256(ruling.workerAwardBps), 10_000);
    }

    function test_DisputeCarriesBoundedClaimAndEvidenceMetadata() public pure {
        JobTypes.Dispute memory dispute = JobTypes.Dispute({
            openedBy: address(0x1234),
            openedAt: 1_700_000_000,
            resolutionDeadline: 1_700_086_400,
            claimHash: keccak256("claim"),
            evidenceHash: keccak256("evidence"),
            evidenceURI: "ipfs://evidence",
            resolved: false
        });

        assertEq(dispute.openedBy, address(0x1234));
        assertEq(dispute.openedAt, 1_700_000_000);
        assertEq(dispute.resolutionDeadline, 1_700_086_400);
        assertEq(dispute.claimHash, keccak256("claim"));
        assertEq(dispute.evidenceHash, keccak256("evidence"));
        assertEq(dispute.evidenceURI, "ipfs://evidence");
        assertFalse(dispute.resolved);
    }

    function test_DesignatedDisputeReturnsNoRuling() public {
        DesignatedDispute module = new DesignatedDispute();
        (JobTypes.DisputeRuling memory ruling, bool exists) = module.getRuling(bytes32(uint256(1)));

        assertFalse(exists);
        assertEq(ruling.clientAwardBps, 0);
        assertEq(ruling.workerAwardBps, 0);
        assertEq(ruling.clientBondSlashBps, 0);
        assertEq(ruling.workerBondSlashBps, 0);
        assertEq(ruling.rulingHash, bytes32(0));
    }
}
