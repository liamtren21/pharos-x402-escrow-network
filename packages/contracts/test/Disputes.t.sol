// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";

import {EscrowVault} from "../contracts/core/EscrowVault.sol";
import {JobManager} from "../contracts/core/JobManager.sol";
import {JobRegistry} from "../contracts/core/JobRegistry.sol";
import {IBondModule} from "../contracts/interfaces/IBondModule.sol";
import {IDisputeModule} from "../contracts/interfaces/IDisputeModule.sol";
import {JobTypes} from "../contracts/libraries/JobTypes.sol";
import {ProtocolErrors} from "../contracts/libraries/ProtocolErrors.sol";
import {DirectHireAssignment} from "../contracts/modules/DirectHireAssignment.sol";
import {FixedPayment} from "../contracts/modules/FixedPayment.sol";
import {FlatBond} from "../contracts/modules/FlatBond.sol";
import {FlatFee} from "../contracts/modules/FlatFee.sol";
import {StaticContentVerifier} from "../contracts/modules/StaticContentVerifier.sol";
import {MockERC20} from "../contracts/mocks/MockERC20.sol";

interface ITask5JobManager {
    function resolveDispute(bytes32 jobId) external;
    function timeoutDispute(bytes32 jobId) external;
}

contract DisputeTestModule is IDisputeModule {
    mapping(bytes32 jobId => JobTypes.DisputeRuling ruling) private rulings;
    mapping(bytes32 jobId => bool exists) private rulingExists;

    function moduleType() external pure returns (bytes32) {
        return keccak256("PHAROS_DISPUTE_DESIGNATED");
    }

    function moduleVersion() external pure returns (uint32) {
        return 1;
    }

    function setRuling(bytes32 jobId, JobTypes.DisputeRuling calldata ruling) external {
        rulings[jobId] = ruling;
        rulingExists[jobId] = true;
    }

    function getRuling(bytes32 jobId)
        external
        view
        returns (JobTypes.DisputeRuling memory ruling, bool exists)
    {
        return (rulings[jobId], rulingExists[jobId]);
    }
}

contract ExactBondTestModule is IBondModule {
    uint256 private immutable clientBond;
    uint256 private immutable workerBond;

    constructor(uint256 clientBond_, uint256 workerBond_) {
        clientBond = clientBond_;
        workerBond = workerBond_;
    }

    function moduleType() external pure returns (bytes32) {
        return keccak256("PHAROS_BOND_FLAT");
    }

    function moduleVersion() external pure returns (uint32) {
        return 1;
    }

    function quoteBonds(uint256)
        external
        view
        returns (uint256 quotedClientBond, uint256 quotedWorkerBond)
    {
        return (clientBond, workerBond);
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
    event DisputeResolved(
        bytes32 indexed jobId, bytes32 indexed rulingHash, bytes32 indexed settlementHash
    );
    event DisputeTimedOut(bytes32 indexed jobId, bytes32 indexed settlementHash);

    address internal CLIENT;
    JobManager internal manager;
    JobRegistry internal registry;
    EscrowVault internal vault;
    MockERC20 internal token;
    JobTypes.ModuleSet internal modules;
    DisputeTestModule internal disputeModule;

    function setUp() public {
        CLIENT = vm.addr(CLIENT_KEY);
        manager = new JobManager(TREASURY);
        registry = manager.registry();
        vault = manager.vault();
        token = new MockERC20();
        disputeModule = new DisputeTestModule();
        modules = JobTypes.ModuleSet({
            assignment: address(new DirectHireAssignment(WORKER)),
            payment: address(new FixedPayment()),
            verifier: address(new StaticContentVerifier(RESULT_HASH)),
            dispute: address(disputeModule),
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

    function test_NormalSettlementReceiptKeepsDisputeFieldsZero() public {
        bytes32 jobId = _verifiedJobWithEconomics(true, 1_000, 50, 25);

        vm.prank(CLIENT);
        manager.acceptResult(jobId);

        JobTypes.SettlementReceipt memory receipt = manager.receipts().getReceipt(jobId);
        assertEq(receipt.disputeClaimHash, bytes32(0));
        assertEq(receipt.disputeEvidenceHash, bytes32(0));
        assertEq(receipt.rulingHash, bytes32(0));
        assertEq(receipt.settlementHash, bytes32(0));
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

    function test_ResolveDisputeSplitUsesBoundedMathAndRecordsExactCommitments() public {
        bytes32 jobId = _openDisputeWithEconomics(1_000, 50, 25);
        bytes32 latestEvidence = keccak256("latest-evidence");
        vm.prank(WORKER);
        manager.addDisputeEvidence(jobId, latestEvidence, "walrus://blob/latest");
        JobTypes.DisputeRuling memory ruling =
            JobTypes.DisputeRuling(6_000, 4_000, 1_000, 2_000, keccak256("split-ruling"));
        disputeModule.setRuling(jobId, ruling);

        JobTypes.Settlement memory settlement = JobTypes.Settlement({
            workerRecipient: WORKER,
            workerPayment: 401,
            clientRecipient: CLIENT,
            clientRefund: 650,
            workerBondRecipient: WORKER,
            workerBondRefund: 20,
            treasury: TREASURY,
            treasuryFee: 4
        });
        bytes32 settlementHash = keccak256(abi.encode(settlement));
        uint256 clientBefore = token.balanceOf(CLIENT);
        uint256 workerBefore = token.balanceOf(WORKER);
        uint256 treasuryBefore = token.balanceOf(TREASURY);

        vm.expectEmit(true, true, true, true, address(manager));
        emit DisputeResolved(jobId, ruling.rulingHash, settlementHash);
        vm.prank(THIRD_PARTY);
        ITask5JobManager(address(manager)).resolveDispute(jobId);

        assertEq(token.balanceOf(CLIENT) - clientBefore, 650);
        assertEq(token.balanceOf(WORKER) - workerBefore, 421);
        assertEq(token.balanceOf(TREASURY) - treasuryBefore, 4);
        assertEq(token.balanceOf(address(vault)), 0);
        assertEq(vault.outstandingLiability(address(token)), 0);
        assertTrue(vault.isFinalized(jobId));
        assertTrue(manager.getDispute(jobId).resolved);
        assertEq(uint256(registry.getJob(jobId).state), uint256(JobTypes.JobState.Settled));

        JobTypes.SettlementReceipt memory receipt = manager.receipts().getReceipt(jobId);
        assertEq(receipt.disputeClaimHash, CLAIM_HASH);
        assertEq(receipt.disputeEvidenceHash, latestEvidence);
        assertEq(receipt.rulingHash, ruling.rulingHash);
        assertEq(receipt.settlementHash, settlementHash);
        assertEq(receipt.treasuryFee, 4);
    }

    function test_ResolveDisputeSupportsClientAndWorkerFullAwards() public {
        bytes32 clientJob = _openDisputeWithEconomics(1_000, 50, 25);
        disputeModule.setRuling(
            clientJob,
            JobTypes.DisputeRuling(10_000, 0, 0, 0, keccak256("client-full"))
        );
        uint256 clientBefore = token.balanceOf(CLIENT);
        uint256 workerBefore = token.balanceOf(WORKER);
        uint256 treasuryBefore = token.balanceOf(TREASURY);
        ITask5JobManager(address(manager)).resolveDispute(clientJob);
        assertEq(token.balanceOf(CLIENT) - clientBefore, 1_050);
        assertEq(token.balanceOf(WORKER) - workerBefore, 25);
        assertEq(token.balanceOf(TREASURY) - treasuryBefore, 0);

        bytes32 workerJob = _openDisputeWithEconomics(1_000, 50, 25);
        disputeModule.setRuling(
            workerJob,
            JobTypes.DisputeRuling(0, 10_000, 0, 0, keccak256("worker-full"))
        );
        clientBefore = token.balanceOf(CLIENT);
        workerBefore = token.balanceOf(WORKER);
        treasuryBefore = token.balanceOf(TREASURY);
        ITask5JobManager(address(manager)).resolveDispute(workerJob);
        assertEq(token.balanceOf(CLIENT) - clientBefore, 50);
        assertEq(token.balanceOf(WORKER) - workerBefore, 1_015);
        assertEq(token.balanceOf(TREASURY) - treasuryBefore, 10);
    }

    function test_ResolveDisputeHandlesRoundingZeroBondsAndMaxBps() public {
        bytes32 roundedJob = _openDisputeWithEconomics(1_001, 50, 25);
        disputeModule.setRuling(
            roundedJob,
            JobTypes.DisputeRuling(3_333, 6_667, 3_333, 6_667, keccak256("rounded"))
        );
        uint256 clientBefore = token.balanceOf(CLIENT);
        uint256 workerBefore = token.balanceOf(WORKER);
        uint256 treasuryBefore = token.balanceOf(TREASURY);
        ITask5JobManager(address(manager)).resolveDispute(roundedJob);
        assertEq(token.balanceOf(CLIENT) - clientBefore, 383);
        assertEq(token.balanceOf(WORKER) - workerBefore, 687);
        assertEq(token.balanceOf(TREASURY) - treasuryBefore, 6);

        modules.bond = address(new FlatBond(0, 0));
        bytes32 zeroBondJob = _openDisputeWithEconomics(1_000, 0, 0);
        disputeModule.setRuling(
            zeroBondJob,
            JobTypes.DisputeRuling(0, 10_000, 10_000, 10_000, keccak256("max-bps"))
        );
        clientBefore = token.balanceOf(CLIENT);
        workerBefore = token.balanceOf(WORKER);
        treasuryBefore = token.balanceOf(TREASURY);
        ITask5JobManager(address(manager)).resolveDispute(zeroBondJob);
        assertEq(token.balanceOf(CLIENT) - clientBefore, 0);
        assertEq(token.balanceOf(WORKER) - workerBefore, 990);
        assertEq(token.balanceOf(TREASURY) - treasuryBefore, 10);
    }

    function testFuzz_ResolveDisputeConservesArbitraryValidEconomics(
        uint256 paymentAmount,
        uint256 clientBond,
        uint256 workerBond,
        uint16 clientAwardBps,
        uint16 clientBondSlashBps,
        uint16 workerBondSlashBps
    ) public {
        paymentAmount = bound(paymentAmount, 1, 1e24);
        clientBond = bound(clientBond, 0, 1e24);
        workerBond = bound(workerBond, 0, 1e24);
        clientAwardBps = uint16(bound(clientAwardBps, 0, 10_000));
        clientBondSlashBps = uint16(bound(clientBondSlashBps, 0, 10_000));
        workerBondSlashBps = uint16(bound(workerBondSlashBps, 0, 10_000));
        _assertResolveConservation(
            paymentAmount,
            clientBond,
            workerBond,
            clientAwardBps,
            clientBondSlashBps,
            workerBondSlashBps
        );
    }

    function _assertResolveConservation(
        uint256 paymentAmount,
        uint256 clientBond,
        uint256 workerBond,
        uint16 clientAwardBps,
        uint16 clientBondSlashBps,
        uint16 workerBondSlashBps
    ) internal {
        uint16 workerAwardBps = uint16(10_000 - clientAwardBps);

        modules.bond = address(new ExactBondTestModule(clientBond, workerBond));
        token.mint(CLIENT, paymentAmount + clientBond);
        token.mint(WORKER, workerBond);
        bytes32 jobId =
            _openDisputeWithEconomics(paymentAmount, clientBond, workerBond);
        JobTypes.DisputeRuling memory ruling = JobTypes.DisputeRuling({
            clientAwardBps: clientAwardBps,
            workerAwardBps: workerAwardBps,
            clientBondSlashBps: clientBondSlashBps,
            workerBondSlashBps: workerBondSlashBps,
            rulingHash: keccak256(
                abi.encode(
                    paymentAmount,
                    clientBond,
                    workerBond,
                    clientAwardBps,
                    clientBondSlashBps,
                    workerBondSlashBps
                )
            )
        });
        disputeModule.setRuling(jobId, ruling);

        uint256 clientPayment = paymentAmount * clientAwardBps / 10_000;
        uint256 workerGross = paymentAmount - clientPayment;
        uint256 clientSlash = clientBond * clientBondSlashBps / 10_000;
        uint256 workerSlash = workerBond * workerBondSlashBps / 10_000;
        uint256 fee = workerGross * 100 / 10_000;
        assertLe(fee, workerGross);
        JobTypes.Settlement memory expected = JobTypes.Settlement({
            workerRecipient: WORKER,
            workerPayment: workerGross - fee + clientSlash,
            clientRecipient: CLIENT,
            clientRefund: clientPayment + clientBond - clientSlash + workerSlash,
            workerBondRecipient: WORKER,
            workerBondRefund: workerBond - workerSlash,
            treasury: TREASURY,
            treasuryFee: fee
        });
        uint256 clientBefore = token.balanceOf(CLIENT);
        uint256 workerBefore = token.balanceOf(WORKER);
        uint256 treasuryBefore = token.balanceOf(TREASURY);

        ITask5JobManager(address(manager)).resolveDispute(jobId);

        uint256 clientDelta = token.balanceOf(CLIENT) - clientBefore;
        uint256 workerDelta = token.balanceOf(WORKER) - workerBefore;
        uint256 treasuryDelta = token.balanceOf(TREASURY) - treasuryBefore;
        assertEq(clientDelta, expected.clientRefund);
        assertEq(workerDelta, expected.workerPayment + expected.workerBondRefund);
        assertEq(treasuryDelta, fee);
        assertEq(clientDelta + workerDelta + treasuryDelta, paymentAmount + clientBond + workerBond);
        assertEq(token.balanceOf(address(vault)), 0);
        assertEq(vault.outstandingLiability(address(token)), 0);
        assertTrue(vault.isFinalized(jobId));
        assertTrue(manager.getDispute(jobId).resolved);
        assertEq(uint256(registry.getJob(jobId).state), uint256(JobTypes.JobState.Settled));

        JobTypes.SettlementReceipt memory receipt = manager.receipts().getReceipt(jobId);
        assertEq(receipt.disputeClaimHash, CLAIM_HASH);
        assertEq(receipt.disputeEvidenceHash, EVIDENCE_HASH);
        assertEq(receipt.rulingHash, ruling.rulingHash);
        assertEq(receipt.settlementHash, keccak256(abi.encode(expected)));
        bytes32 receiptHash = manager.receipts().receiptHash(jobId);

        vm.expectRevert(
            abi.encodeWithSelector(ProtocolErrors.InvalidState.selector, JobTypes.JobState.Settled)
        );
        ITask5JobManager(address(manager)).resolveDispute(jobId);
        vm.expectRevert(
            abi.encodeWithSelector(ProtocolErrors.InvalidState.selector, JobTypes.JobState.Settled)
        );
        ITask5JobManager(address(manager)).timeoutDispute(jobId);
        assertEq(manager.receipts().receiptHash(jobId), receiptHash);
    }

    function test_ResolveDisputeConservesMaximumBoundedEconomics() public {
        _assertResolveConservation(
            1e24, 1e24, 1e24, 0, 10_000, 10_000
        );
    }

    function test_ResolveDisputeRejectsMissingAndInvalidRulings() public {
        bytes32 missingJob = _openDisputeWithEconomics(1_000, 50, 25);
        vm.expectRevert(
            abi.encodeWithSelector(ProtocolErrors.MissingRuling.selector, missingJob)
        );
        ITask5JobManager(address(manager)).resolveDispute(missingJob);

        bytes32 invalidSumJob = _openDisputeWithEconomics(1_000, 50, 25);
        disputeModule.setRuling(
            invalidSumJob,
            JobTypes.DisputeRuling(5_000, 4_999, 0, 0, keccak256("invalid-sum"))
        );
        vm.expectRevert(abi.encodeWithSelector(ProtocolErrors.InvalidBps.selector, 9_999));
        ITask5JobManager(address(manager)).resolveDispute(invalidSumJob);

        bytes32 invalidSlashJob = _openDisputeWithEconomics(1_000, 50, 25);
        disputeModule.setRuling(
            invalidSlashJob,
            JobTypes.DisputeRuling(5_000, 5_000, 10_001, 0, keccak256("invalid-slash"))
        );
        vm.expectRevert(abi.encodeWithSelector(ProtocolErrors.InvalidBps.selector, 10_001));
        ITask5JobManager(address(manager)).resolveDispute(invalidSlashJob);

        bytes32 zeroHashJob = _openDisputeWithEconomics(1_000, 50, 25);
        disputeModule.setRuling(
            zeroHashJob, JobTypes.DisputeRuling(5_000, 5_000, 0, 0, bytes32(0))
        );
        vm.expectRevert(
            abi.encodeWithSelector(ProtocolErrors.InvalidRuling.selector, zeroHashJob)
        );
        ITask5JobManager(address(manager)).resolveDispute(zeroHashJob);
    }

    function test_ResolveDisputeRejectsAfterDeadlineAndDuplicateResolution() public {
        bytes32 exactJob = _openDisputeWithEconomics(1_000, 50, 25);
        disputeModule.setRuling(
            exactJob, JobTypes.DisputeRuling(5_000, 5_000, 0, 0, keccak256("exact"))
        );
        vm.warp(manager.getDispute(exactJob).resolutionDeadline);
        ITask5JobManager(address(manager)).resolveDispute(exactJob);

        bytes32 lateJob = _openDisputeWithEconomics(1_000, 50, 25);
        disputeModule.setRuling(
            lateJob, JobTypes.DisputeRuling(5_000, 5_000, 0, 0, keccak256("late"))
        );
        uint256 deadline = manager.getDispute(lateJob).resolutionDeadline;
        vm.warp(deadline + 1);
        vm.expectRevert(
            abi.encodeWithSelector(ProtocolErrors.ResolutionWindowExpired.selector, deadline)
        );
        ITask5JobManager(address(manager)).resolveDispute(lateJob);

        bytes32 resolvedJob = _openDisputeWithEconomics(1_000, 50, 25);
        disputeModule.setRuling(
            resolvedJob, JobTypes.DisputeRuling(5_000, 5_000, 0, 0, keccak256("resolved"))
        );
        ITask5JobManager(address(manager)).resolveDispute(resolvedJob);
        vm.expectRevert(
            abi.encodeWithSelector(ProtocolErrors.InvalidState.selector, JobTypes.JobState.Settled)
        );
        ITask5JobManager(address(manager)).resolveDispute(resolvedJob);
    }

    function test_OpenedDisputeTimeoutIsStrictAndRecordsCanonicalRefund() public {
        bytes32 jobId = _openDisputeWithEconomics(1_000, 50, 25);
        uint256 deadline = manager.getDispute(jobId).resolutionDeadline;
        vm.warp(deadline - 1);
        vm.expectRevert(
            abi.encodeWithSelector(ProtocolErrors.DeadlineNotReached.selector, deadline + 1)
        );
        ITask5JobManager(address(manager)).timeoutDispute(jobId);

        vm.warp(deadline);
        vm.expectRevert(
            abi.encodeWithSelector(ProtocolErrors.DeadlineNotReached.selector, deadline + 1)
        );
        ITask5JobManager(address(manager)).timeoutDispute(jobId);

        JobTypes.Settlement memory settlement = _refundSettlement();
        bytes32 settlementHash = keccak256(abi.encode(settlement));
        uint256 clientBefore = token.balanceOf(CLIENT);
        uint256 workerBefore = token.balanceOf(WORKER);
        vm.warp(deadline + 1);
        vm.expectEmit(true, true, false, true, address(manager));
        emit DisputeTimedOut(jobId, settlementHash);
        vm.prank(THIRD_PARTY);
        ITask5JobManager(address(manager)).timeoutDispute(jobId);

        assertEq(token.balanceOf(CLIENT) - clientBefore, 1_050);
        assertEq(token.balanceOf(WORKER) - workerBefore, 25);
        assertEq(vault.outstandingLiability(address(token)), 0);
        assertEq(uint256(registry.getJob(jobId).state), uint256(JobTypes.JobState.Refunded));
        assertTrue(manager.getDispute(jobId).resolved);
        JobTypes.SettlementReceipt memory receipt = manager.receipts().getReceipt(jobId);
        assertEq(receipt.disputeClaimHash, CLAIM_HASH);
        assertEq(receipt.disputeEvidenceHash, EVIDENCE_HASH);
        assertEq(receipt.rulingHash, bytes32(0));
        assertEq(receipt.settlementHash, settlementHash);
    }

    function test_RejectedWithoutOpenedDisputeTimesOutAfterOpeningWindow() public {
        bytes32 jobId = _verifiedJobWithEconomics(false, 1_000, 50, 25);
        uint256 deadline = manager.rejectedAt(jobId) + 1 hours;
        vm.warp(deadline - 1);
        vm.expectRevert(
            abi.encodeWithSelector(ProtocolErrors.DeadlineNotReached.selector, deadline + 1)
        );
        ITask5JobManager(address(manager)).timeoutDispute(jobId);

        vm.warp(deadline);
        vm.expectRevert(
            abi.encodeWithSelector(ProtocolErrors.DeadlineNotReached.selector, deadline + 1)
        );
        ITask5JobManager(address(manager)).timeoutDispute(jobId);

        bytes32 settlementHash = keccak256(abi.encode(_refundSettlement()));
        vm.warp(deadline + 1);
        vm.expectEmit(true, true, false, true, address(manager));
        emit DisputeTimedOut(jobId, settlementHash);
        ITask5JobManager(address(manager)).timeoutDispute(jobId);

        JobTypes.SettlementReceipt memory receipt = manager.receipts().getReceipt(jobId);
        assertEq(receipt.disputeClaimHash, bytes32(0));
        assertEq(receipt.disputeEvidenceHash, bytes32(0));
        assertEq(receipt.rulingHash, bytes32(0));
        assertEq(receipt.settlementHash, settlementHash);
        assertEq(token.balanceOf(address(vault)), 0);
        assertEq(vault.outstandingLiability(address(token)), 0);
    }

    function test_LateRulingCannotSettleAfterTimeout() public {
        bytes32 jobId = _openDisputeWithEconomics(1_000, 50, 25);
        vm.warp(uint256(manager.getDispute(jobId).resolutionDeadline) + 1);
        ITask5JobManager(address(manager)).timeoutDispute(jobId);
        disputeModule.setRuling(
            jobId, JobTypes.DisputeRuling(0, 10_000, 0, 0, keccak256("too-late"))
        );

        vm.expectRevert(
            abi.encodeWithSelector(ProtocolErrors.InvalidState.selector, JobTypes.JobState.Refunded)
        );
        ITask5JobManager(address(manager)).resolveDispute(jobId);
        vm.expectRevert(
            abi.encodeWithSelector(ProtocolErrors.InvalidState.selector, JobTypes.JobState.Refunded)
        );
        ITask5JobManager(address(manager)).timeoutDispute(jobId);
    }

    function test_SubmittedRulingDoesNotBlockTimeoutAfterDeadline() public {
        bytes32 jobId = _openDisputeWithEconomics(1_001, 50, 25);
        disputeModule.setRuling(
            jobId,
            JobTypes.DisputeRuling(3_333, 6_667, 10_000, 10_000, keccak256("pending-ruling"))
        );
        uint256 deadline = manager.getDispute(jobId).resolutionDeadline;
        uint256 clientBefore = token.balanceOf(CLIENT);
        uint256 workerBefore = token.balanceOf(WORKER);
        uint256 treasuryBefore = token.balanceOf(TREASURY);

        vm.warp(deadline + 1);
        ITask5JobManager(address(manager)).timeoutDispute(jobId);

        assertEq(token.balanceOf(CLIENT) - clientBefore, 1_051);
        assertEq(token.balanceOf(WORKER) - workerBefore, 25);
        assertEq(token.balanceOf(TREASURY) - treasuryBefore, 0);
        assertEq(uint256(registry.getJob(jobId).state), uint256(JobTypes.JobState.Refunded));
        assertTrue(vault.isFinalized(jobId));
        assertEq(vault.outstandingLiability(address(token)), 0);
        JobTypes.SettlementReceipt memory receipt = manager.receipts().getReceipt(jobId);
        assertEq(receipt.disputeClaimHash, CLAIM_HASH);
        assertEq(receipt.disputeEvidenceHash, EVIDENCE_HASH);
        assertEq(receipt.rulingHash, bytes32(0));
        assertTrue(receipt.settlementHash != bytes32(0));

        vm.expectRevert(
            abi.encodeWithSelector(ProtocolErrors.InvalidState.selector, JobTypes.JobState.Refunded)
        );
        ITask5JobManager(address(manager)).resolveDispute(jobId);
    }

    function _openVerifiedDispute() internal returns (bytes32 jobId) {
        jobId = _verifiedJob(true);
        vm.prank(CLIENT);
        manager.openDispute(jobId, CLAIM_HASH, EVIDENCE_HASH, EVIDENCE_URI);
    }

    function _openDisputeWithEconomics(
        uint256 paymentAmount,
        uint256 clientBond,
        uint256 workerBond
    ) internal returns (bytes32 jobId) {
        jobId = _verifiedJobWithEconomics(true, paymentAmount, clientBond, workerBond);
        vm.prank(CLIENT);
        manager.openDispute(jobId, CLAIM_HASH, EVIDENCE_HASH, EVIDENCE_URI);
    }

    function _verifiedJobWithEconomics(
        bool accepted,
        uint256 paymentAmount,
        uint256 clientBond,
        uint256 workerBond
    ) internal returns (bytes32 jobId) {
        bytes32 submittedHash = accepted ? RESULT_HASH : keccak256("wrong");
        jobId = _createJobWithEconomics(
            uint64(block.timestamp + 1 days),
            1 hours,
            paymentAmount,
            clientBond,
            workerBond
        );
        vm.prank(CLIENT);
        manager.assignDirect(jobId, WORKER, modules);
        vm.prank(CLIENT);
        manager.fundJob(jobId);
        vm.prank(WORKER);
        manager.acceptAssignment(jobId);
        vm.prank(WORKER);
        manager.startWork(jobId);
        vm.prank(WORKER);
        manager.submitResult(jobId, submittedHash, hex"1234");
        assertEq(manager.verifyResult(jobId), accepted);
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
        return _createJobWithEconomics(
            workDeadline, challengeDeadlineSeconds, 1_000 ether, 50 ether, 25 ether
        );
    }

    function _createJobWithEconomics(
        uint64 workDeadline,
        uint64 challengeDeadlineSeconds,
        uint256 paymentAmount,
        uint256 clientBond,
        uint256 workerBond
    ) internal returns (bytes32 jobId) {
        JobTypes.CanonicalJobTerms memory terms = JobTypes.CanonicalJobTerms({
            schema: "pharos.escrow.job.v1",
            jobType: "digital.audit.v1",
            verificationMethod: "content.audit.v1",
            paymentToken: address(token),
            paymentAmount: paymentAmount,
            clientBond: clientBond,
            workerBond: workerBond,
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

    function _refundSettlement() internal view returns (JobTypes.Settlement memory) {
        return JobTypes.Settlement({
            workerRecipient: WORKER,
            workerPayment: 0,
            clientRecipient: CLIENT,
            clientRefund: 1_050,
            workerBondRecipient: WORKER,
            workerBondRefund: 25,
            treasury: address(0),
            treasuryFee: 0
        });
    }
}
