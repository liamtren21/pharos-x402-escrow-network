// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";

import {ReceiptRegistry} from "../contracts/core/ReceiptRegistry.sol";
import {JobTypes} from "../contracts/libraries/JobTypes.sol";
import {ProtocolErrors} from "../contracts/libraries/ProtocolErrors.sol";

contract ReceiptRegistryTest is Test {
    address internal constant MANAGER = address(0x1000);
    bytes32 internal constant JOB_ID =
        0x1111111111111111111111111111111111111111111111111111111111111111;

    ReceiptRegistry internal registry;

    function setUp() public {
        registry = new ReceiptRegistry(MANAGER);
    }

    function test_OnlyManagerRecordsExactlyOneReceipt() public {
        JobTypes.SettlementReceipt memory receipt = _receipt();
        vm.expectRevert(abi.encodeWithSelector(ProtocolErrors.Unauthorized.selector, address(this)));
        registry.recordReceipt(JOB_ID, receipt);

        vm.prank(MANAGER);
        registry.recordReceipt(JOB_ID, receipt);
        vm.expectRevert(abi.encodeWithSelector(ProtocolErrors.DuplicateReceipt.selector, JOB_ID));
        vm.prank(MANAGER);
        registry.recordReceipt(JOB_ID, receipt);
    }

    function test_ReceiptCommitsToEveryRequiredField() public {
        JobTypes.SettlementReceipt memory receipt = _receipt();
        vm.prank(MANAGER);
        registry.recordReceipt(JOB_ID, receipt);

        JobTypes.SettlementReceipt memory stored = registry.getReceipt(JOB_ID);
        assertEq(stored.jobId, JOB_ID);
        assertEq(uint256(stored.terminalState), uint256(JobTypes.JobState.Settled));
        assertEq(stored.paymentAmount, 1_000);
        assertEq(stored.treasuryFee, 10);
        assertEq(stored.clientBond, 50);
        assertEq(stored.workerBond, 25);
        assertEq(stored.resultHash, bytes32(uint256(0x2222222222222222222222222222222222222222222222222222222222222222)));
        assertEq(stored.evidenceHash, bytes32(uint256(0x3333333333333333333333333333333333333333333333333333333333333333)));
        assertEq(stored.timestamp, 1_700_000_000);
        assertEq(stored.disputeClaimHash, bytes32(uint256(0x4444444444444444444444444444444444444444444444444444444444444444)));
        assertEq(stored.disputeEvidenceHash, bytes32(uint256(0x5555555555555555555555555555555555555555555555555555555555555555)));
        assertEq(stored.rulingHash, bytes32(uint256(0x6666666666666666666666666666666666666666666666666666666666666666)));
        assertEq(stored.settlementHash, bytes32(uint256(0x7777777777777777777777777777777777777777777777777777777777777777)));
    }

    function test_ReceiptHashMatchesTypeScriptKnownAnswer() public {
        vm.prank(MANAGER);
        registry.recordReceipt(JOB_ID, _receipt());
        assertEq(
            registry.receiptHash(JOB_ID),
            0x7be40f2c7a68c761ec9852ad03cefbfaf162f9c776b2e751a17aaee0f376d737
        );
    }

    function test_RejectsUnknownAndInvalidReceipt() public {
        vm.expectRevert(abi.encodeWithSelector(ProtocolErrors.UnknownReceipt.selector, JOB_ID));
        registry.getReceipt(JOB_ID);

        JobTypes.SettlementReceipt memory receipt = _receipt();
        receipt.jobId = bytes32(uint256(2));
        vm.expectRevert(ProtocolErrors.InvalidValue.selector);
        vm.prank(MANAGER);
        registry.recordReceipt(JOB_ID, receipt);
    }

    function test_RejectsMalformedExtendedTerminalReceipts() public {
        JobTypes.SettlementReceipt memory receipt = _receipt();
        receipt.disputeClaimHash = bytes32(0);
        _expectInvalidReceipt(receipt);

        receipt = _receipt();
        receipt.disputeEvidenceHash = bytes32(0);
        _expectInvalidReceipt(receipt);

        receipt = _receipt();
        receipt.settlementHash = bytes32(0);
        _expectInvalidReceipt(receipt);

        receipt = _receipt();
        receipt.terminalState = JobTypes.JobState.Refunded;
        _expectInvalidReceipt(receipt);

        receipt = _receipt();
        receipt.rulingHash = bytes32(0);
        _expectInvalidReceipt(receipt);
    }

    function test_AcceptsOpenedDisputeAndRejectedNoRecordTimeoutReceipts() public {
        JobTypes.SettlementReceipt memory openedTimeout = _receipt();
        openedTimeout.terminalState = JobTypes.JobState.Refunded;
        openedTimeout.treasuryFee = 0;
        openedTimeout.rulingHash = bytes32(0);
        vm.prank(MANAGER);
        registry.recordReceipt(JOB_ID, openedTimeout);

        bytes32 rejectedJobId = keccak256("rejected-no-record");
        JobTypes.SettlementReceipt memory rejectedTimeout = _receipt();
        rejectedTimeout.jobId = rejectedJobId;
        rejectedTimeout.terminalState = JobTypes.JobState.Refunded;
        rejectedTimeout.treasuryFee = 0;
        rejectedTimeout.disputeClaimHash = bytes32(0);
        rejectedTimeout.disputeEvidenceHash = bytes32(0);
        rejectedTimeout.rulingHash = bytes32(0);
        vm.prank(MANAGER);
        registry.recordReceipt(rejectedJobId, rejectedTimeout);
    }

    function test_AcceptsNormalReceiptWithZeroDisputeFields() public {
        JobTypes.SettlementReceipt memory receipt = _receipt();
        receipt.disputeClaimHash = bytes32(0);
        receipt.disputeEvidenceHash = bytes32(0);
        receipt.rulingHash = bytes32(0);
        receipt.settlementHash = bytes32(0);

        vm.prank(MANAGER);
        registry.recordReceipt(JOB_ID, receipt);
    }

    function _expectInvalidReceipt(JobTypes.SettlementReceipt memory receipt) internal {
        vm.expectRevert(ProtocolErrors.InvalidValue.selector);
        vm.prank(MANAGER);
        registry.recordReceipt(JOB_ID, receipt);
    }

    function _receipt() internal pure returns (JobTypes.SettlementReceipt memory) {
        return JobTypes.SettlementReceipt({
            jobId: JOB_ID,
            terminalState: JobTypes.JobState.Settled,
            paymentAmount: 1_000,
            treasuryFee: 10,
            clientBond: 50,
            workerBond: 25,
            resultHash: bytes32(uint256(0x2222222222222222222222222222222222222222222222222222222222222222)),
            evidenceHash: bytes32(uint256(0x3333333333333333333333333333333333333333333333333333333333333333)),
            timestamp: 1_700_000_000,
            disputeClaimHash: bytes32(uint256(0x4444444444444444444444444444444444444444444444444444444444444444)),
            disputeEvidenceHash: bytes32(uint256(0x5555555555555555555555555555555555555555555555555555555555555555)),
            rulingHash: bytes32(uint256(0x6666666666666666666666666666666666666666666666666666666666666666)),
            settlementHash: bytes32(uint256(0x7777777777777777777777777777777777777777777777777777777777777777))
        });
    }
}
