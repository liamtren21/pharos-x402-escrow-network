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

contract DisputeTestModule is IDisputeModule {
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

contract DisputesTest is Test {
    uint256 internal constant CLIENT_KEY = 0xA11CE;
    address internal constant WORKER = address(0x3000);
    address internal constant THIRD_PARTY = address(0x5000);
    address internal constant TREASURY = address(0x4000);
    bytes32 internal constant RESULT_HASH = keccak256("result");
    bytes32 internal constant CLAIM_HASH = keccak256("claim");
    bytes32 internal constant EVIDENCE_HASH = keccak256("walrus-evidence");
    string internal constant EVIDENCE_URI = "walrus://blob/evidence-1";

    event DisputeOpened(
        bytes32 indexed jobId,
        address indexed openedBy,
        bytes32 indexed claimHash,
        bytes32 evidenceHash,
        string evidenceURI,
        uint64 resolutionDeadline
    );
    event DisputeEvidenceAdded(
        bytes32 indexed jobId,
        address indexed submittedBy,
        bytes32 indexed evidenceHash,
        string evidenceURI
    );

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
            dispute: address(new DisputeTestModule()),
            bond: address(new FlatBond(500, 250)),
            fee: address(new FlatFee())
        });
        token.mint(CLIENT, 10_500 ether);
        token.mint(WORKER, 250 ether);
        vm.prank(CLIENT);
        token.approve(address(vault), type(uint256).max);
        vm.prank(WORKER);
        token.approve(address(vault), type(uint256).max);
    }

    function test_ClientOpensFromVerifyingAndStoresExactWalrusCommitments() public {
        bytes32 jobId = _verifiedJob(true);
        uint64 openedAt = uint64(block.timestamp);
        uint64 resolutionDeadline = openedAt + 1 hours;

        vm.expectEmit(true, true, true, true, address(manager));
        emit DisputeOpened(
            jobId, CLIENT, CLAIM_HASH, EVIDENCE_HASH, EVIDENCE_URI, resolutionDeadline
        );
        vm.prank(CLIENT);
        manager.openDispute(jobId, CLAIM_HASH, EVIDENCE_HASH, EVIDENCE_URI);

        JobTypes.Dispute memory dispute = manager.getDispute(jobId);
        assertEq(dispute.openedBy, CLIENT);
        assertEq(dispute.openedAt, openedAt);
        assertEq(dispute.resolutionDeadline, resolutionDeadline);
        assertEq(dispute.claimHash, CLAIM_HASH);
        assertEq(dispute.evidenceHash, EVIDENCE_HASH);
        assertEq(dispute.evidenceURI, EVIDENCE_URI);
        assertFalse(dispute.resolved);
        assertEq(uint256(registry.getJob(jobId).state), uint256(JobTypes.JobState.Disputed));
    }

    function test_WorkerOpensFromVerifierRejectedDisputedState() public {
        bytes32 jobId = _verifiedJob(false);
        uint64 resolutionDeadline = uint64(block.timestamp + 1 hours);

        vm.expectEmit(true, true, true, true, address(manager));
        emit DisputeOpened(
            jobId, WORKER, CLAIM_HASH, EVIDENCE_HASH, EVIDENCE_URI, resolutionDeadline
        );
        vm.prank(WORKER);
        manager.openDispute(jobId, CLAIM_HASH, EVIDENCE_HASH, EVIDENCE_URI);

        assertEq(manager.getDispute(jobId).openedBy, WORKER);
        assertEq(uint256(registry.getJob(jobId).state), uint256(JobTypes.JobState.Disputed));
    }

    function test_BothPartiesAppendEvidenceAndLatestCommitmentIsStored() public {
        bytes32 jobId = _openVerifiedDispute();
        bytes32 clientEvidence = keccak256("client-evidence");
        bytes32 workerEvidence = keccak256("worker-evidence");
        string memory clientURI = "walrus://blob/client";
        string memory workerURI = "walrus://blob/worker";

        vm.expectEmit(true, true, true, true, address(manager));
        emit DisputeEvidenceAdded(jobId, CLIENT, clientEvidence, clientURI);
        vm.prank(CLIENT);
        manager.addDisputeEvidence(jobId, clientEvidence, clientURI);

        vm.expectEmit(true, true, true, true, address(manager));
        emit DisputeEvidenceAdded(jobId, WORKER, workerEvidence, workerURI);
        vm.prank(WORKER);
        manager.addDisputeEvidence(jobId, workerEvidence, workerURI);

        JobTypes.Dispute memory dispute = manager.getDispute(jobId);
        assertEq(dispute.evidenceHash, workerEvidence);
        assertEq(dispute.evidenceURI, workerURI);
    }

    function test_EvidenceAllowedAtResolutionDeadlineButRejectedAfter() public {
        bytes32 jobId = _openVerifiedDispute();
        uint64 resolutionDeadline = manager.getDispute(jobId).resolutionDeadline;

        vm.warp(resolutionDeadline);
        vm.prank(CLIENT);
        manager.addDisputeEvidence(
            jobId, keccak256("deadline-evidence"), "walrus://blob/deadline"
        );

        vm.warp(uint256(resolutionDeadline) + 1);
        vm.expectRevert(
            abi.encodeWithSelector(ProtocolErrors.DeadlinePassed.selector, resolutionDeadline)
        );
        vm.prank(WORKER);
        manager.addDisputeEvidence(
            jobId, keccak256("late-evidence"), "walrus://blob/late"
        );
    }

    function test_ThirdPartyCannotOpenOrAddEvidence() public {
        bytes32 jobId = _verifiedJob(true);
        vm.expectRevert(abi.encodeWithSelector(ProtocolErrors.Unauthorized.selector, THIRD_PARTY));
        vm.prank(THIRD_PARTY);
        manager.openDispute(jobId, CLAIM_HASH, EVIDENCE_HASH, EVIDENCE_URI);

        vm.prank(CLIENT);
        manager.openDispute(jobId, CLAIM_HASH, EVIDENCE_HASH, EVIDENCE_URI);
        vm.expectRevert(abi.encodeWithSelector(ProtocolErrors.Unauthorized.selector, THIRD_PARTY));
        vm.prank(THIRD_PARTY);
        manager.addDisputeEvidence(jobId, EVIDENCE_HASH, EVIDENCE_URI);
    }

    function test_CannotOpenDuplicateDispute() public {
        bytes32 jobId = _openVerifiedDispute();
        vm.expectRevert(
            abi.encodeWithSelector(ProtocolErrors.DuplicateDispute.selector, jobId)
        );
        vm.prank(WORKER);
        manager.openDispute(jobId, CLAIM_HASH, EVIDENCE_HASH, EVIDENCE_URI);
    }

    function test_OpenRejectsInvalidEvidenceCommitments() public {
        bytes32 zeroClaimJob = _verifiedJob(true);
        vm.expectRevert(ProtocolErrors.InvalidEvidence.selector);
        vm.prank(CLIENT);
        manager.openDispute(zeroClaimJob, bytes32(0), EVIDENCE_HASH, EVIDENCE_URI);

        bytes32 zeroEvidenceJob = _verifiedJob(true);
        vm.expectRevert(ProtocolErrors.InvalidEvidence.selector);
        vm.prank(CLIENT);
        manager.openDispute(zeroEvidenceJob, CLAIM_HASH, bytes32(0), EVIDENCE_URI);

        bytes32 emptyURIJob = _verifiedJob(true);
        vm.expectRevert(ProtocolErrors.InvalidEvidence.selector);
        vm.prank(CLIENT);
        manager.openDispute(emptyURIJob, CLAIM_HASH, EVIDENCE_HASH, "");
    }

    function test_AddEvidenceRejectsMissingDisputeAndInvalidCommitments() public {
        bytes32 missingJob = _verifiedJob(true);
        vm.expectRevert(
            abi.encodeWithSelector(ProtocolErrors.UnknownDispute.selector, missingJob)
        );
        vm.prank(CLIENT);
        manager.addDisputeEvidence(missingJob, EVIDENCE_HASH, EVIDENCE_URI);

        bytes32 jobId = _openVerifiedDispute();
        vm.expectRevert(ProtocolErrors.InvalidEvidence.selector);
        vm.prank(CLIENT);
        manager.addDisputeEvidence(jobId, bytes32(0), EVIDENCE_URI);

        vm.expectRevert(ProtocolErrors.InvalidEvidence.selector);
        vm.prank(WORKER);
        manager.addDisputeEvidence(jobId, EVIDENCE_HASH, "");
    }

    function test_OpensAtAcceptedAndRejectedDeadlineExactly() public {
        bytes32 acceptedJob = _verifiedJob(true);
        vm.warp(manager.verifiedAt(acceptedJob) + 1 hours);
        vm.prank(CLIENT);
        manager.openDispute(acceptedJob, CLAIM_HASH, EVIDENCE_HASH, EVIDENCE_URI);

        bytes32 rejectedJob = _verifiedJob(false);
        vm.warp(manager.rejectedAt(rejectedJob) + 1 hours);
        vm.prank(WORKER);
        manager.openDispute(rejectedJob, CLAIM_HASH, EVIDENCE_HASH, EVIDENCE_URI);
    }

    function test_CannotOpenAfterAcceptedOrRejectedChallengeWindow() public {
        bytes32 acceptedJob = _verifiedJob(true);
        uint256 acceptedDeadline = manager.verifiedAt(acceptedJob) + 1 hours;
        vm.warp(acceptedDeadline + 1);
        vm.expectRevert(
            abi.encodeWithSelector(ProtocolErrors.DeadlinePassed.selector, acceptedDeadline)
        );
        vm.prank(CLIENT);
        manager.openDispute(acceptedJob, CLAIM_HASH, EVIDENCE_HASH, EVIDENCE_URI);

        bytes32 rejectedJob = _verifiedJob(false);
        uint256 rejectedDeadline = manager.rejectedAt(rejectedJob) + 1 hours;
        vm.warp(rejectedDeadline + 1);
        vm.expectRevert(
            abi.encodeWithSelector(ProtocolErrors.DeadlinePassed.selector, rejectedDeadline)
        );
        vm.prank(WORKER);
        manager.openDispute(rejectedJob, CLAIM_HASH, EVIDENCE_HASH, EVIDENCE_URI);
    }

    function test_CannotOpenFromInvalidStates() public {
        bytes32 draftJob = _createJob(1 days, 1 hours);
        vm.expectRevert(
            abi.encodeWithSelector(ProtocolErrors.InvalidState.selector, JobTypes.JobState.Draft)
        );
        vm.prank(CLIENT);
        manager.openDispute(draftJob, CLAIM_HASH, EVIDENCE_HASH, EVIDENCE_URI);

        bytes32 submittedJob = _submittedJob(RESULT_HASH);
        vm.expectRevert(
            abi.encodeWithSelector(ProtocolErrors.InvalidState.selector, JobTypes.JobState.Submitted)
        );
        vm.prank(WORKER);
        manager.openDispute(submittedJob, CLAIM_HASH, EVIDENCE_HASH, EVIDENCE_URI);
    }

    function test_GetUnknownDisputeReverts() public {
        bytes32 jobId = keccak256("unknown-dispute");
        vm.expectRevert(abi.encodeWithSelector(ProtocolErrors.UnknownDispute.selector, jobId));
        manager.getDispute(jobId);
    }

    function test_NormalSettlementIsFrozenAfterDisputeOpens() public {
        bytes32 jobId = _openVerifiedDispute();
        vm.expectRevert(
            abi.encodeWithSelector(ProtocolErrors.InvalidState.selector, JobTypes.JobState.Disputed)
        );
        vm.prank(CLIENT);
        manager.acceptResult(jobId);

        vm.warp(block.timestamp + 1 hours);
        vm.expectRevert(
            abi.encodeWithSelector(ProtocolErrors.InvalidState.selector, JobTypes.JobState.Disputed)
        );
        manager.settleAfterChallengeWindow(jobId);
        assertEq(token.balanceOf(address(vault)), 1_075 ether);
        assertFalse(vault.isFinalized(jobId));
    }

    function test_RejectsResolutionDeadlineUint64Overflow() public {
        bytes32 jobId = _submittedJobWithDeadlines(
            RESULT_HASH, type(uint64).max, 1 hours
        );
        vm.warp(uint256(type(uint64).max) - 1 hours + 1);
        manager.verifyResult(jobId);

        vm.expectRevert(ProtocolErrors.InvalidValue.selector);
        vm.prank(CLIENT);
        manager.openDispute(jobId, CLAIM_HASH, EVIDENCE_HASH, EVIDENCE_URI);
    }

    function _openVerifiedDispute() internal returns (bytes32 jobId) {
        jobId = _verifiedJob(true);
        vm.prank(CLIENT);
        manager.openDispute(jobId, CLAIM_HASH, EVIDENCE_HASH, EVIDENCE_URI);
    }

    function _verifiedJob(bool accepted) internal returns (bytes32 jobId) {
        jobId = _submittedJob(accepted ? RESULT_HASH : keccak256("wrong"));
        assertEq(manager.verifyResult(jobId), accepted);
    }

    function _submittedJob(bytes32 resultHash) internal returns (bytes32 jobId) {
        return _submittedJobWithDeadlines(resultHash, uint64(block.timestamp + 1 days), 1 hours);
    }

    function _submittedJobWithDeadlines(
        bytes32 resultHash,
        uint64 workDeadline,
        uint64 challengeDeadlineSeconds
    ) internal returns (bytes32 jobId) {
        jobId = _createJob(workDeadline, challengeDeadlineSeconds);
        vm.prank(CLIENT);
        manager.assignDirect(jobId, WORKER, modules);
        vm.prank(CLIENT);
        manager.fundJob(jobId);
        vm.prank(WORKER);
        manager.acceptAssignment(jobId);
        vm.prank(WORKER);
        manager.startWork(jobId);
        vm.prank(WORKER);
        manager.submitResult(jobId, resultHash, hex"1234");
    }

    function _createJob(uint64 workDeadline, uint64 challengeDeadlineSeconds)
        internal
        returns (bytes32 jobId)
    {
        JobTypes.CanonicalJobTerms memory terms = JobTypes.CanonicalJobTerms({
            schema: "pharos.escrow.job.v1",
            jobType: "digital.audit.v1",
            verificationMethod: "content.audit.v1",
            paymentToken: address(token),
            paymentAmount: 1_000 ether,
            clientBond: 50 ether,
            workerBond: 25 ether,
            workDeadline: workDeadline,
            challengeDeadlineSeconds: challengeDeadlineSeconds,
            spec: JobTypes.ArtifactRef({
                blobId: "walrus-blob",
                contentHash: keccak256("content"),
                schema: "audit.spec.v1",
                accessPolicyHash: keccak256("policy")
            })
        });
        bytes32 termsHash = manager.hashCanonicalTerms(terms);
        uint256 nonce = manager.createJobNonce(CLIENT);
        uint64 deadline = type(uint64).max;
        bytes32 digest = manager.hashCreateJobIntent(CLIENT, termsHash, nonce, deadline);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(CLIENT_KEY, digest);
        jobId = manager.createJob(
            terms, CLIENT, nonce, deadline, abi.encodePacked(r, s, v)
        );
    }
}
