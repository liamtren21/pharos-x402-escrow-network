// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";

import {EscrowVault} from "../contracts/core/EscrowVault.sol";
import {JobManager} from "../contracts/core/JobManager.sol";
import {JobRegistry} from "../contracts/core/JobRegistry.sol";
import {IDisputeModule} from "../contracts/interfaces/IDisputeModule.sol";
import {JobTypes} from "../contracts/libraries/JobTypes.sol";
import {ProtocolErrors} from "../contracts/libraries/ProtocolErrors.sol";
import {DirectHireAssignment} from "../contracts/modules/DirectHireAssignment.sol";
import {FixedPayment} from "../contracts/modules/FixedPayment.sol";
import {FlatBond} from "../contracts/modules/FlatBond.sol";
import {FlatFee} from "../contracts/modules/FlatFee.sol";
import {StaticContentVerifier} from "../contracts/modules/StaticContentVerifier.sol";
import {MockERC20} from "../contracts/mocks/MockERC20.sol";

contract DesignatedDisputeModule is IDisputeModule {
    function moduleType() external pure returns (bytes32) {
        return keccak256("PHAROS_DISPUTE_DESIGNATED");
    }

    function moduleVersion() external pure returns (uint32) {
        return 1;
    }

    function getRuling(bytes32)
        external
        pure
        returns (JobTypes.DisputeRuling memory ruling, bool exists)
    {
        ruling = JobTypes.DisputeRuling(0, 0, 0, 0, bytes32(0));
        exists = false;
    }
}

contract WrongTypeModule {
    function moduleType() external pure returns (bytes32) {
        return keccak256("WRONG");
    }

    function moduleVersion() external pure returns (uint32) {
        return 1;
    }
}

contract LegacyRuleOnlyDisputeModule {
    function moduleType() external pure returns (bytes32) {
        return keccak256("PHAROS_DISPUTE_DESIGNATED");
    }

    function moduleVersion() external pure returns (uint32) {
        return 1;
    }

    function rule(bytes32) external pure returns (bytes32) {
        return keccak256("legacy-rule");
    }
}

contract JobLifecycleTest is Test {
    uint256 internal constant CLIENT_KEY = 0xA11CE;
    address internal constant WORKER = address(0x3000);
    address internal constant TREASURY = address(0x4000);
    bytes32 internal constant RESULT_HASH = keccak256("result");

    address internal CLIENT;
    JobManager internal manager;
    JobRegistry internal registry;
    EscrowVault internal vault;
    MockERC20 internal token;
    JobTypes.ModuleSet internal modules;

    function setUp() public {
        CLIENT = vm.addr(CLIENT_KEY);
        manager = new JobManager(TREASURY);
        registry = manager.registry();
        vault = manager.vault();
        token = new MockERC20();
        modules = JobTypes.ModuleSet({
            assignment: address(new DirectHireAssignment(WORKER)),
            payment: address(new FixedPayment()),
            verifier: address(new StaticContentVerifier(RESULT_HASH)),
            dispute: address(new DesignatedDisputeModule()),
            bond: address(new FlatBond(500, 250)),
            fee: address(new FlatFee())
        });
        token.mint(CLIENT, 1_050 ether);
        token.mint(WORKER, 25 ether);
        vm.prank(CLIENT);
        token.approve(address(vault), type(uint256).max);
        vm.prank(WORKER);
        token.approve(address(vault), type(uint256).max);
    }

    function test_DirectHireHappyPathSettlesOnce() public {
        bytes32 jobId = _createAndAssign();
        _fundAcceptStart(jobId);
        vm.prank(WORKER);
        manager.submitResult(jobId, RESULT_HASH, hex"1234");
        assertTrue(manager.verifyResult(jobId));

        vm.prank(CLIENT);
        manager.acceptResult(jobId);

        assertEq(uint256(registry.getJob(jobId).state), uint256(JobTypes.JobState.Settled));
        assertEq(token.balanceOf(WORKER), 1_015 ether);
        assertEq(token.balanceOf(CLIENT), 50 ether);
        assertEq(token.balanceOf(TREASURY), 10 ether);
        assertEq(token.balanceOf(address(vault)), 0);
        assertEq(vault.outstandingLiability(address(token)), 0);
        JobTypes.SettlementReceipt memory receipt = manager.receipts().getReceipt(jobId);
        assertEq(uint256(receipt.terminalState), uint256(JobTypes.JobState.Settled));
        assertEq(receipt.paymentAmount, 1_000 ether);
        assertEq(receipt.treasuryFee, 10 ether);
        assertEq(receipt.clientBond, 50 ether);
        assertEq(receipt.workerBond, 25 ether);
        assertEq(receipt.resultHash, RESULT_HASH);
        assertEq(receipt.evidenceHash, keccak256(hex"1234"));

        vm.expectRevert(
            abi.encodeWithSelector(ProtocolErrors.InvalidState.selector, JobTypes.JobState.Settled)
        );
        vm.prank(CLIENT);
        manager.acceptResult(jobId);
    }

    function test_CanonicalCommitmentMustMatchEveryOperationalField() public {
        JobTypes.CanonicalJobTerms memory terms = _canonicalTerms();
        bytes32 signedHash = manager.hashCanonicalTerms(terms);
        uint64 deadline = uint64(block.timestamp + 1 hours);
        bytes memory signature = _signCreate(signedHash, 0, deadline);
        terms.paymentAmount += 1;

        vm.expectPartialRevert(ProtocolErrors.InvalidSignature.selector);
        manager.createJob(terms, CLIENT, 0, deadline, signature);
    }

    function test_CanonicalCommitmentMatchesTypeScriptKnownAnswer() public view {
        JobTypes.CanonicalJobTerms memory terms = JobTypes.CanonicalJobTerms({
            schema: "pharos.escrow.job.v1",
            jobType: "digital.audit.v1",
            verificationMethod: "content.audit.v1",
            paymentToken: address(0x1234),
            paymentAmount: 1_000,
            clientBond: 50,
            workerBond: 25,
            workDeadline: 1_700_000_000,
            challengeDeadlineSeconds: 3_600,
            spec: JobTypes.ArtifactRef({
                blobId: "walrus-blob",
                contentHash: bytes32(uint256(0x1111111111111111111111111111111111111111111111111111111111111111)),
                schema: "audit.spec.v1",
                accessPolicyHash: bytes32(
                    uint256(0x2222222222222222222222222222222222222222222222222222222222222222)
                )
            })
        });
        assertEq(
            manager.hashCanonicalTerms(terms),
            0x8a3c4c324da5d2f8c7be5df932ce0fa29c59c57fa8a7db852252a5ae2bf63ca1
        );
    }

    function test_CreateIntentSupportsRelayersAndRejectsReplayOrExpiredIntent() public {
        JobTypes.CanonicalJobTerms memory terms = _canonicalTerms();
        bytes32 termsHash = manager.hashCanonicalTerms(terms);
        uint64 deadline = uint64(block.timestamp + 1 hours);
        bytes memory signature = _signCreate(termsHash, 0, deadline);

        manager.createJob(terms, CLIENT, 0, deadline, signature);
        assertEq(manager.createJobNonce(CLIENT), 1);

        vm.expectPartialRevert(ProtocolErrors.InvalidNonce.selector);
        manager.createJob(terms, CLIENT, 0, deadline, signature);

        uint64 expiredDeadline = deadline;
        vm.warp(uint256(expiredDeadline) + 1);
        vm.expectPartialRevert(ProtocolErrors.DeadlinePassed.selector);
        manager.createJob(terms, CLIENT, 1, expiredDeadline, "");
    }

    function test_CannotFundBeforeAssignment() public {
        bytes32 jobId = _createJob();
        vm.expectRevert(
            abi.encodeWithSelector(ProtocolErrors.InvalidState.selector, JobTypes.JobState.Draft)
        );
        vm.prank(CLIENT);
        manager.fundJob(jobId);
    }

    function test_CannotStartBeforeWorkerBondAcceptance() public {
        bytes32 jobId = _createAndAssign();
        vm.prank(CLIENT);
        manager.fundJob(jobId);

        vm.expectRevert(abi.encodeWithSelector(ProtocolErrors.WorkerNotLocked.selector, jobId));
        vm.prank(WORKER);
        manager.startWork(jobId);
    }

    function test_CannotSubmitAfterDeadline() public {
        bytes32 jobId = _createAndAssign();
        _fundAcceptStart(jobId);
        vm.warp(block.timestamp + 2 days);

        vm.expectPartialRevert(ProtocolErrors.DeadlinePassed.selector);
        vm.prank(WORKER);
        manager.submitResult(jobId, RESULT_HASH, "");
    }

    function test_CannotFundExpiredAssignment() public {
        bytes32 jobId = _createAndAssign();
        vm.warp(block.timestamp + 2 days);

        vm.expectPartialRevert(ProtocolErrors.DeadlinePassed.selector);
        vm.prank(CLIENT);
        manager.fundJob(jobId);
    }

    function test_CannotAcceptOrStartAfterDeadline() public {
        bytes32 expiredAcceptanceJob = _createAndAssign();
        vm.prank(CLIENT);
        manager.fundJob(expiredAcceptanceJob);
        vm.warp(uint256(registry.getJob(expiredAcceptanceJob).terms.workDeadline) + 1);

        vm.expectPartialRevert(ProtocolErrors.DeadlinePassed.selector);
        vm.prank(WORKER);
        manager.acceptAssignment(expiredAcceptanceJob);
        manager.refundExpired(expiredAcceptanceJob);

        bytes32 expiredStartJob = _createAndAssign();
        vm.prank(CLIENT);
        manager.fundJob(expiredStartJob);
        vm.prank(WORKER);
        manager.acceptAssignment(expiredStartJob);
        vm.warp(uint256(registry.getJob(expiredStartJob).terms.workDeadline) + 1);

        vm.expectPartialRevert(ProtocolErrors.DeadlinePassed.selector);
        vm.prank(WORKER);
        manager.startWork(expiredStartJob);
    }

    function test_VerifierRejectionDoesNotSlashOrSettle() public {
        bytes32 jobId = _createAndAssign();
        _fundAcceptStart(jobId);
        vm.prank(WORKER);
        manager.submitResult(jobId, keccak256("wrong"), "");

        assertFalse(manager.verifyResult(jobId));
        assertEq(uint256(registry.getJob(jobId).state), uint256(JobTypes.JobState.Disputed));
        assertEq(manager.rejectedAt(jobId), block.timestamp);
        assertEq(token.balanceOf(address(vault)), 1_075 ether);
        assertEq(vault.outstandingLiability(address(token)), 1_075 ether);
        assertFalse(vault.isFinalized(jobId));
    }

    function test_SettlesAfterChallengeWindow() public {
        bytes32 jobId = _createAndAssign();
        _fundAcceptStart(jobId);
        vm.prank(WORKER);
        manager.submitResult(jobId, RESULT_HASH, "");
        manager.verifyResult(jobId);

        vm.expectPartialRevert(ProtocolErrors.DeadlineNotReached.selector);
        manager.settleAfterChallengeWindow(jobId);
        vm.warp(block.timestamp + 1 hours);
        manager.settleAfterChallengeWindow(jobId);
        assertEq(uint256(registry.getJob(jobId).state), uint256(JobTypes.JobState.Settled));
    }

    function test_RefundsExpiredFundedJob() public {
        bytes32 jobId = _createAndAssign();
        vm.prank(CLIENT);
        manager.fundJob(jobId);
        vm.warp(block.timestamp + 2 days);
        manager.refundExpired(jobId);

        assertEq(uint256(registry.getJob(jobId).state), uint256(JobTypes.JobState.Refunded));
        assertEq(token.balanceOf(CLIENT), 1_050 ether);
        JobTypes.SettlementReceipt memory receipt = manager.receipts().getReceipt(jobId);
        assertEq(uint256(receipt.terminalState), uint256(JobTypes.JobState.Refunded));
        assertEq(receipt.paymentAmount, 1_000 ether);
        assertEq(receipt.treasuryFee, 0);
        assertEq(receipt.resultHash, bytes32(0));
    }

    function test_CannotRefundAResultSubmittedBeforeDeadline() public {
        bytes32 jobId = _createAndAssign();
        _fundAcceptStart(jobId);
        vm.prank(WORKER);
        manager.submitResult(jobId, RESULT_HASH, "");
        vm.warp(block.timestamp + 2 days);

        vm.expectRevert(
            abi.encodeWithSelector(ProtocolErrors.InvalidState.selector, JobTypes.JobState.Submitted)
        );
        manager.refundExpired(jobId);
        assertEq(token.balanceOf(address(vault)), 1_075 ether);
        assertFalse(vault.isFinalized(jobId));
    }

    function test_RejectsInvalidCanonicalSchemaAndArtifact() public {
        JobTypes.CanonicalJobTerms memory terms = _canonicalTerms();
        terms.schema = "wrong";
        vm.expectRevert(ProtocolErrors.InvalidValue.selector);
        manager.createJob(terms, CLIENT, 0, uint64(block.timestamp + 1 hours), "");

        terms = _canonicalTerms();
        terms.spec.contentHash = bytes32(0);
        vm.expectRevert(ProtocolErrors.InvalidValue.selector);
        manager.createJob(terms, CLIENT, 0, uint64(block.timestamp + 1 hours), "");
    }

    function test_AssignmentRejectsNoCodeWrongTypeAndWrongBondQuote() public {
        bytes32 jobId = _createJob();
        JobTypes.ModuleSet memory invalid = modules;
        invalid.fee = address(0xBEEF);
        vm.expectRevert(abi.encodeWithSelector(ProtocolErrors.InvalidModule.selector, address(0xBEEF)));
        vm.prank(CLIENT);
        manager.assignDirect(jobId, WORKER, invalid);

        invalid = modules;
        invalid.fee = address(new WrongTypeModule());
        vm.expectPartialRevert(ProtocolErrors.UnsupportedModule.selector);
        vm.prank(CLIENT);
        manager.assignDirect(jobId, WORKER, invalid);

        invalid = modules;
        invalid.bond = address(new FlatBond(100, 100));
        vm.expectRevert(ProtocolErrors.InvalidValue.selector);
        vm.prank(CLIENT);
        manager.assignDirect(jobId, WORKER, invalid);
    }

    function test_AssignmentRejectsLegacyRuleOnlyDisputeModule() public {
        bytes32 jobId = _createJob();
        JobTypes.ModuleSet memory invalid = modules;
        invalid.dispute = address(new LegacyRuleOnlyDisputeModule());

        vm.expectRevert(
            abi.encodeWithSelector(ProtocolErrors.InvalidModule.selector, invalid.dispute)
        );
        vm.prank(CLIENT);
        manager.assignDirect(jobId, WORKER, invalid);
    }

    function _createAndAssign() internal returns (bytes32 jobId) {
        jobId = _createJob();
        vm.prank(CLIENT);
        manager.assignDirect(jobId, WORKER, modules);
    }

    function _createJob() internal returns (bytes32 jobId) {
        JobTypes.CanonicalJobTerms memory terms = _canonicalTerms();
        bytes32 termsHash = manager.hashCanonicalTerms(terms);
        uint256 nonce = manager.createJobNonce(CLIENT);
        uint64 deadline = uint64(block.timestamp + 1 hours);
        jobId = manager.createJob(terms, CLIENT, nonce, deadline, _signCreate(termsHash, nonce, deadline));
    }

    function _fundAcceptStart(bytes32 jobId) internal {
        vm.prank(CLIENT);
        manager.fundJob(jobId);
        vm.prank(WORKER);
        manager.acceptAssignment(jobId);
        vm.prank(WORKER);
        manager.startWork(jobId);
    }

    function _canonicalTerms() internal view returns (JobTypes.CanonicalJobTerms memory) {
        return JobTypes.CanonicalJobTerms({
            schema: "pharos.escrow.job.v1",
            jobType: "digital.audit.v1",
            verificationMethod: "content.audit.v1",
            paymentToken: address(token),
            paymentAmount: 1_000 ether,
            clientBond: 50 ether,
            workerBond: 25 ether,
            workDeadline: uint64(block.timestamp + 1 days),
            challengeDeadlineSeconds: 1 hours,
            spec: JobTypes.ArtifactRef({
                blobId: "walrus-blob",
                contentHash: keccak256("content"),
                schema: "audit.spec.v1",
                accessPolicyHash: keccak256("policy")
            })
        });
    }

    function _signCreate(bytes32 termsHash, uint256 nonce, uint64 deadline)
        internal
        view
        returns (bytes memory)
    {
        bytes32 digest = manager.hashCreateJobIntent(CLIENT, termsHash, nonce, deadline);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(CLIENT_KEY, digest);
        return abi.encodePacked(r, s, v);
    }
}
