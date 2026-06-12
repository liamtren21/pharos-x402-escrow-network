// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";

import {JobTypes} from "../contracts/libraries/JobTypes.sol";
import {ProtocolErrors} from "../contracts/libraries/ProtocolErrors.sol";
import {DirectHireAssignment} from "../contracts/modules/DirectHireAssignment.sol";
import {DesignatedDispute} from "../contracts/modules/DesignatedDispute.sol";
import {FixedPayment} from "../contracts/modules/FixedPayment.sol";
import {FlatBond} from "../contracts/modules/FlatBond.sol";
import {FlatFee} from "../contracts/modules/FlatFee.sol";
import {StaticContentVerifier} from "../contracts/modules/StaticContentVerifier.sol";

contract ModulesTest is Test {
    address internal constant CLIENT = address(0x2000);
    address internal constant WORKER = address(0x3000);
    bytes32 internal constant ARTIFACT_HASH = keccak256("artifact");

    function test_DirectHireOnlyAcceptsSelectedWorker() public {
        DirectHireAssignment module = new DirectHireAssignment(WORKER);
        JobTypes.Job memory job = _job();

        assertTrue(module.validateAssignment(bytes32(0), job, WORKER));
        assertFalse(module.validateAssignment(bytes32(0), job, address(0x4000)));
    }

    function test_DirectHireRejectsZeroSelectedWorker() public {
        vm.expectRevert(ProtocolErrors.ZeroAddress.selector);
        new DirectHireAssignment(address(0));
    }

    function test_FixedPaymentReturnsFrozenJobAmounts() public {
        FixedPayment module = new FixedPayment();
        JobTypes.Settlement memory settlement = module.quoteSettlement(bytes32(0), _job());

        assertEq(settlement.workerRecipient, WORKER);
        assertEq(settlement.workerPayment, 1_000 ether);
        assertEq(settlement.clientRecipient, CLIENT);
        assertEq(settlement.clientRefund, 50 ether);
        assertEq(settlement.workerBondRecipient, WORKER);
        assertEq(settlement.workerBondRefund, 25 ether);
        assertEq(settlement.treasury, address(0));
        assertEq(settlement.treasuryFee, 0);
    }

    function test_StaticVerifierOnlyAcceptsExpectedArtifact() public {
        StaticContentVerifier module = new StaticContentVerifier(ARTIFACT_HASH);
        JobTypes.Job memory job = _job();

        assertTrue(module.verify(bytes32(0), job, ARTIFACT_HASH));
        assertFalse(module.verify(bytes32(0), job, keccak256("wrong")));
    }

    function test_StaticVerifierRejectsZeroExpectedHash() public {
        vm.expectRevert(ProtocolErrors.InvalidValue.selector);
        new StaticContentVerifier(bytes32(0));
    }

    function test_FlatBondReturnsConfiguredBasisPoints() public {
        FlatBond module = new FlatBond(500, 250);
        (uint256 clientBond, uint256 workerBond) = module.quoteBonds(1_000 ether);

        assertEq(clientBond, 50 ether);
        assertEq(workerBond, 25 ether);
    }

    function test_FlatBondHandlesMaximumPaymentWithoutIntermediateOverflow() public {
        FlatBond module = new FlatBond(10_000, 10_000);
        (uint256 clientBond, uint256 workerBond) = module.quoteBonds(type(uint256).max);

        assertEq(clientBond, type(uint256).max);
        assertEq(workerBond, type(uint256).max);
    }

    function test_FlatBondRejectsBasisPointsAboveOneHundredPercent() public {
        vm.expectRevert(ProtocolErrors.InvalidValue.selector);
        new FlatBond(10_001, 0);
        vm.expectRevert(ProtocolErrors.InvalidValue.selector);
        new FlatBond(0, 10_001);
    }

    function test_FlatFeeChargesOnePercentAndZeroOnRefunds() public {
        FlatFee module = new FlatFee();
        assertEq(module.quoteFee(1_000 ether, false), 10 ether);
        assertEq(module.quoteFee(1_000 ether, true), 0);
    }

    function test_FlatFeeHandlesMaximumPaymentWithoutIntermediateOverflow() public {
        FlatFee module = new FlatFee();
        assertEq(module.quoteFee(type(uint256).max, false), type(uint256).max / 100);
    }

    function test_ModulesExposeStableUniqueTypesAndVersionOne() public {
        DirectHireAssignment assignment = new DirectHireAssignment(WORKER);
        FixedPayment payment = new FixedPayment();
        StaticContentVerifier verifier = new StaticContentVerifier(ARTIFACT_HASH);
        FlatBond bond = new FlatBond(500, 250);
        FlatFee fee = new FlatFee();
        DesignatedDispute dispute = new DesignatedDispute();

        assertEq(assignment.moduleVersion(), 1);
        assertEq(payment.moduleVersion(), 1);
        assertEq(verifier.moduleVersion(), 1);
        assertEq(bond.moduleVersion(), 1);
        assertEq(fee.moduleVersion(), 1);
        assertEq(dispute.moduleVersion(), 1);
        assertTrue(assignment.moduleType() != payment.moduleType());
        assertTrue(payment.moduleType() != verifier.moduleType());
        assertTrue(verifier.moduleType() != bond.moduleType());
        assertTrue(bond.moduleType() != fee.moduleType());
        assertTrue(fee.moduleType() != dispute.moduleType());
    }

    function _job() internal pure returns (JobTypes.Job memory job) {
        job.client = CLIENT;
        job.worker = WORKER;
        job.terms.paymentAmount = 1_000 ether;
        job.terms.clientBond = 50 ether;
        job.terms.workerBond = 25 ether;
    }
}
