// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";

import {JobTypes} from "../contracts/libraries/JobTypes.sol";
import {ProtocolErrors} from "../contracts/libraries/ProtocolErrors.sol";
import {DesignatedDispute} from "../contracts/modules/DesignatedDispute.sol";
import {MultisigDispute} from "../contracts/modules/MultisigDispute.sol";

contract MultisigDisputeTest is Test {
    address internal constant ARBITRATOR = address(0xA11CE);
    address internal constant UNAUTHORIZED_CALLER = address(0xB0B);
    bytes32 internal constant JOB_ID = bytes32(uint256(1));
    bytes32 internal constant RULING_HASH = keccak256("multisig-ruling");

    MultisigDispute internal multisig;

    event RulingSubmitted(
        bytes32 indexed jobId,
        bytes32 indexed rulingHash,
        uint16 clientAwardBps,
        uint16 workerAwardBps,
        uint16 clientBondSlashBps,
        uint16 workerBondSlashBps
    );

    function setUp() public {
        multisig = new MultisigDispute(ARBITRATOR);
    }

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

    function test_ConstructorRejectsZeroArbitrator() public {
        vm.expectRevert(ProtocolErrors.ZeroAddress.selector);
        new MultisigDispute(address(0));
    }

    function test_ModuleMetadataMatchesDesignatedDisputeType() public view {
        assertEq(multisig.moduleType(), keccak256("PHAROS_DISPUTE_DESIGNATED"));
        assertEq(multisig.moduleVersion(), 1);
        assertEq(multisig.arbitrator(), ARBITRATOR);
    }

    function test_OnlyArbitratorCanSubmitRuling() public {
        vm.prank(UNAUTHORIZED_CALLER);
        vm.expectRevert(
            abi.encodeWithSelector(ProtocolErrors.Unauthorized.selector, UNAUTHORIZED_CALLER)
        );
        multisig.submitRuling(JOB_ID, _validRuling());
    }

    function test_RejectsZeroJobId() public {
        vm.prank(ARBITRATOR);
        vm.expectRevert(
            abi.encodeWithSelector(ProtocolErrors.InvalidRuling.selector, bytes32(0))
        );
        multisig.submitRuling(bytes32(0), _validRuling());
    }

    function test_RejectsAwardBpsThatDoNotSumToDenominator() public {
        JobTypes.DisputeRuling memory ruling = _validRuling();
        ruling.workerAwardBps = 3_999;

        vm.prank(ARBITRATOR);
        vm.expectRevert(abi.encodeWithSelector(ProtocolErrors.InvalidBps.selector, 9_999));
        multisig.submitRuling(JOB_ID, ruling);
    }

    function test_RejectsClientBondSlashBpsAboveDenominator() public {
        JobTypes.DisputeRuling memory ruling = _validRuling();
        ruling.clientBondSlashBps = 10_001;

        vm.prank(ARBITRATOR);
        vm.expectRevert(abi.encodeWithSelector(ProtocolErrors.InvalidBps.selector, 10_001));
        multisig.submitRuling(JOB_ID, ruling);
    }

    function test_RejectsWorkerBondSlashBpsAboveDenominator() public {
        JobTypes.DisputeRuling memory ruling = _validRuling();
        ruling.workerBondSlashBps = 10_001;

        vm.prank(ARBITRATOR);
        vm.expectRevert(abi.encodeWithSelector(ProtocolErrors.InvalidBps.selector, 10_001));
        multisig.submitRuling(JOB_ID, ruling);
    }

    function test_RejectsZeroRulingHash() public {
        JobTypes.DisputeRuling memory ruling = _validRuling();
        ruling.rulingHash = bytes32(0);

        vm.prank(ARBITRATOR);
        vm.expectRevert(abi.encodeWithSelector(ProtocolErrors.InvalidRuling.selector, JOB_ID));
        multisig.submitRuling(JOB_ID, ruling);
    }

    function test_RejectsDuplicateSubmission() public {
        JobTypes.DisputeRuling memory ruling = _validRuling();
        vm.startPrank(ARBITRATOR);
        multisig.submitRuling(JOB_ID, ruling);

        vm.expectRevert(
            abi.encodeWithSelector(ProtocolErrors.RulingAlreadySubmitted.selector, JOB_ID)
        );
        multisig.submitRuling(JOB_ID, ruling);
        vm.stopPrank();
    }

    function test_ValidSubmissionEmitsAndStoresExactRuling() public {
        JobTypes.DisputeRuling memory expected = _validRuling();

        vm.prank(ARBITRATOR);
        vm.expectEmit(true, true, false, true);
        emit RulingSubmitted(
            JOB_ID,
            expected.rulingHash,
            expected.clientAwardBps,
            expected.workerAwardBps,
            expected.clientBondSlashBps,
            expected.workerBondSlashBps
        );
        multisig.submitRuling(JOB_ID, expected);

        (JobTypes.DisputeRuling memory actual, bool exists) = multisig.getRuling(JOB_ID);

        assertTrue(exists);
        assertEq(actual.clientAwardBps, expected.clientAwardBps);
        assertEq(actual.workerAwardBps, expected.workerAwardBps);
        assertEq(actual.clientBondSlashBps, expected.clientBondSlashBps);
        assertEq(actual.workerBondSlashBps, expected.workerBondSlashBps);
        assertEq(actual.rulingHash, expected.rulingHash);
    }

    function _validRuling() internal pure returns (JobTypes.DisputeRuling memory) {
        return JobTypes.DisputeRuling({
            clientAwardBps: 6_000,
            workerAwardBps: 4_000,
            clientBondSlashBps: 1_000,
            workerBondSlashBps: 2_000,
            rulingHash: RULING_HASH
        });
    }
}
