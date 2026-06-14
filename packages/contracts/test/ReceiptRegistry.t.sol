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
    }

    function test_ReceiptHashMatchesTypeScriptKnownAnswer() public {
        vm.prank(MANAGER);
        registry.recordReceipt(JOB_ID, _receipt());
        assertEq(
            registry.receiptHash(JOB_ID),
            0x2a0d5a907029ee163ad7346e827c3ea227a1a8aead454fc2766c426e902a8601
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
            disputeClaimHash: bytes32(0),
            disputeEvidenceHash: bytes32(0),
            rulingHash: bytes32(0),
            settlementHash: bytes32(0)
        });
    }
}
