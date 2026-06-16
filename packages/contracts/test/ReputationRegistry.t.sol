// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";

import {ReceiptRegistry} from "../contracts/core/ReceiptRegistry.sol";
import {ReputationRegistry} from "../contracts/core/ReputationRegistry.sol";
import {JobTypes} from "../contracts/libraries/JobTypes.sol";
import {ProtocolErrors} from "../contracts/libraries/ProtocolErrors.sol";

contract ReputationRegistryTest is Test {
    address internal constant ADMIN = address(0x1000);
    address internal constant RECORDER = address(0x2000);
    address internal constant AGENT = address(0x3000);
    address internal constant MANAGER = address(0x4000);
    bytes32 internal constant JOB_ID = keccak256("job");

    ReceiptRegistry internal receipts;
    ReputationRegistry internal reputation;

    function setUp() public {
        receipts = new ReceiptRegistry(MANAGER);
        reputation = new ReputationRegistry(ADMIN, RECORDER, address(receipts));
        vm.prank(MANAGER);
        receipts.recordReceipt(JOB_ID, _receipt());
    }

    function test_RecordsExactlyOneReceiptContribution() public {
        bytes32 receiptHash = receipts.receiptHash(JOB_ID);
        vm.prank(RECORDER);
        reputation.recordContribution(JOB_ID, AGENT, true, false, 30);

        ReputationRegistry.Reputation memory score = reputation.getReputation(AGENT);
        assertEq(score.completedJobs, 1);
        assertEq(score.verifiedJobs, 1);
        assertEq(score.disputedJobs, 0);
        assertEq(score.totalValueSettled, 1_000);
        assertEq(score.cumulativeResponseSeconds, 30);
        assertTrue(reputation.processedReceipt(receiptHash));

        vm.expectRevert(abi.encodeWithSelector(ProtocolErrors.DuplicateReceipt.selector, JOB_ID));
        vm.prank(RECORDER);
        reputation.recordContribution(JOB_ID, AGENT, true, false, 30);
    }

    function test_RejectsUnknownReceiptAndUnauthorizedRecorder() public {
        vm.expectRevert(abi.encodeWithSelector(ProtocolErrors.Unauthorized.selector, address(this)));
        reputation.recordContribution(JOB_ID, AGENT, true, false, 30);

        vm.expectRevert(abi.encodeWithSelector(ProtocolErrors.UnknownReceipt.selector, bytes32(uint256(1))));
        vm.prank(RECORDER);
        reputation.recordContribution(bytes32(uint256(1)), AGENT, true, false, 30);
    }

    function test_OwnerRotatesRecorder() public {
        address nextRecorder = address(0x5000);
        vm.prank(ADMIN);
        reputation.setRecorder(nextRecorder);
        assertEq(reputation.recorder(), nextRecorder);

        vm.expectRevert(abi.encodeWithSelector(ProtocolErrors.Unauthorized.selector, RECORDER));
        vm.prank(RECORDER);
        reputation.recordContribution(JOB_ID, AGENT, true, false, 30);
    }

    function _receipt() internal pure returns (JobTypes.SettlementReceipt memory) {
        return JobTypes.SettlementReceipt({
            jobId: JOB_ID,
            terminalState: JobTypes.JobState.Settled,
            paymentAmount: 1_000,
            treasuryFee: 10,
            clientBond: 50,
            workerBond: 25,
            resultHash: keccak256("result"),
            evidenceHash: keccak256("evidence"),
            timestamp: 1_700_000_000,
            disputeClaimHash: bytes32(0),
            disputeEvidenceHash: bytes32(0),
            rulingHash: bytes32(0),
            settlementHash: bytes32(0)
        });
    }
}
