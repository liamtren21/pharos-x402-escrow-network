// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {SignatureChecker} from "@openzeppelin/contracts/utils/cryptography/SignatureChecker.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

import {EscrowVault} from "./EscrowVault.sol";
import {JobRegistry} from "./JobRegistry.sol";
import {ReceiptRegistry} from "./ReceiptRegistry.sol";
import {IAssignmentModule} from "../interfaces/IAssignmentModule.sol";
import {IBondModule} from "../interfaces/IBondModule.sol";
import {IDisputeModule} from "../interfaces/IDisputeModule.sol";
import {IFeeModule} from "../interfaces/IFeeModule.sol";
import {IPaymentModule} from "../interfaces/IPaymentModule.sol";
import {IProtocolModule} from "../interfaces/IProtocolModule.sol";
import {IVerifierModule} from "../interfaces/IVerifierModule.sol";
import {JobTypes} from "../libraries/JobTypes.sol";
import {ProtocolErrors} from "../libraries/ProtocolErrors.sol";

contract JobManager is ReentrancyGuard, EIP712 {
    bytes32 public constant JOB_SCHEMA_HASH = keccak256("pharos.escrow.job.v1");
    bytes32 public constant CREATE_JOB_INTENT_TYPEHASH = keccak256(
        "CreateJobIntent(address client,bytes32 termsHash,uint256 nonce,uint64 deadline)"
    );
    bytes32 public constant ASSIGNMENT_TYPE = keccak256("PHAROS_ASSIGNMENT_DIRECT_HIRE");
    bytes32 public constant PAYMENT_TYPE = keccak256("PHAROS_PAYMENT_FIXED");
    bytes32 public constant VERIFIER_TYPE = keccak256("PHAROS_VERIFIER_STATIC_CONTENT");
    bytes32 public constant DISPUTE_TYPE = keccak256("PHAROS_DISPUTE_DESIGNATED");
    bytes32 public constant BOND_TYPE = keccak256("PHAROS_BOND_FLAT");
    bytes32 public constant FEE_TYPE = keccak256("PHAROS_FEE_FLAT");
    uint32 public constant SUPPORTED_MODULE_VERSION = 1;
    uint256 private constant BPS_DENOMINATOR = 10_000;

    JobRegistry public immutable registry;
    EscrowVault public immutable vault;
    ReceiptRegistry public immutable receipts;
    address public immutable treasury;

    mapping(bytes32 jobId => JobTypes.Dispute dispute) private disputes;
    mapping(bytes32 jobId => bytes32 resultHash) public resultHashes;
    mapping(bytes32 jobId => bytes32 evidenceHash) public evidenceHashes;
    mapping(bytes32 jobId => uint256 verifiedAt) public verifiedAt;
    // Anchors the party-opened dispute window after verifier rejection.
    mapping(bytes32 jobId => uint256 timestamp) public rejectedAt;
    mapping(bytes32 jobId => bool accepted) public assignmentAccepted;
    mapping(address client => uint256 nonce) public createJobNonce;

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

    constructor(address treasury_) EIP712("Pharos x402 Escrow Network", "1") {
        if (treasury_ == address(0)) {
            revert ProtocolErrors.ZeroAddress();
        }
        treasury = treasury_;
        registry = new JobRegistry(address(this));
        vault = new EscrowVault(address(this));
        receipts = new ReceiptRegistry(address(this));
    }

    function hashCanonicalTerms(JobTypes.CanonicalJobTerms calldata terms)
        public
        pure
        returns (bytes32)
    {
        return keccak256(abi.encode(terms));
    }

    function hashCreateJobIntent(address client, bytes32 termsHash, uint256 nonce, uint64 deadline)
        public
        view
        returns (bytes32)
    {
        return _hashTypedDataV4(
            keccak256(abi.encode(CREATE_JOB_INTENT_TYPEHASH, client, termsHash, nonce, deadline))
        );
    }

    function createJob(
        JobTypes.CanonicalJobTerms calldata canonicalTerms,
        address client,
        uint256 nonce,
        uint64 deadline,
        bytes calldata signature
    )
        external
        nonReentrant
        returns (bytes32 jobId)
    {
        _validateCanonicalTerms(canonicalTerms);
        bytes32 actual = hashCanonicalTerms(canonicalTerms);
        if (block.timestamp > deadline) {
            revert ProtocolErrors.DeadlinePassed(deadline);
        }
        uint256 expectedNonce = createJobNonce[client];
        if (nonce != expectedNonce) {
            revert ProtocolErrors.InvalidNonce(client, expectedNonce, nonce);
        }
        bytes32 digest = hashCreateJobIntent(client, actual, nonce, deadline);
        if (!SignatureChecker.isValidSignatureNow(client, digest, signature)) {
            revert ProtocolErrors.InvalidSignature(client);
        }
        createJobNonce[client] = expectedNonce + 1;
        JobTypes.JobTerms memory terms = JobTypes.JobTerms({
            termsHash: actual,
            jobTypeHash: keccak256(bytes(canonicalTerms.jobType)),
            verificationMethodHash: keccak256(bytes(canonicalTerms.verificationMethod)),
            paymentToken: canonicalTerms.paymentToken,
            paymentAmount: canonicalTerms.paymentAmount,
            clientBond: canonicalTerms.clientBond,
            workerBond: canonicalTerms.workerBond,
            workDeadline: canonicalTerms.workDeadline,
            challengeDeadlineSeconds: canonicalTerms.challengeDeadlineSeconds,
            specHash: keccak256(abi.encode(canonicalTerms.spec))
        });
        jobId = registry.createJob(client, terms);
    }

    function openJob(bytes32 jobId) external nonReentrant {
        JobTypes.Job memory job = registry.getJob(jobId);
        _onlyClient(job);
        _requireState(job, JobTypes.JobState.Draft);
        registry.setState(jobId, JobTypes.JobState.Open);
    }

    function assignDirect(bytes32 jobId, address worker, JobTypes.ModuleSet calldata modules)
        external
        nonReentrant
    {
        JobTypes.Job memory job = registry.getJob(jobId);
        _onlyClient(job);
        if (job.state != JobTypes.JobState.Draft && job.state != JobTypes.JobState.Open) {
            revert ProtocolErrors.InvalidState(job.state);
        }
        _validateModules(modules);
        if (!IAssignmentModule(modules.assignment).validateAssignment(jobId, job, worker)) {
            revert ProtocolErrors.InvalidValue();
        }
        (uint256 clientBond, uint256 workerBond) =
            IBondModule(modules.bond).quoteBonds(job.terms.paymentAmount);
        if (clientBond != job.terms.clientBond || workerBond != job.terms.workerBond) {
            revert ProtocolErrors.InvalidValue();
        }
        registry.assignWorker(jobId, worker, modules);
    }

    function fundJob(bytes32 jobId) external nonReentrant {
        JobTypes.Job memory job = registry.getJob(jobId);
        _onlyClient(job);
        _requireState(job, JobTypes.JobState.Assigned);
        _ensureBeforeWorkDeadline(job);
        vault.lockClientFunds(
            jobId,
            job.client,
            job.terms.paymentToken,
            job.terms.paymentAmount,
            job.terms.clientBond
        );
        registry.setState(jobId, JobTypes.JobState.Funded);
    }

    function acceptAssignment(bytes32 jobId) external nonReentrant {
        JobTypes.Job memory job = registry.getJob(jobId);
        _onlyWorker(job);
        _requireState(job, JobTypes.JobState.Funded);
        _ensureBeforeWorkDeadline(job);
        vault.lockWorkerBond(jobId, job.worker, job.terms.paymentToken, job.terms.workerBond);
        assignmentAccepted[jobId] = true;
    }

    function startWork(bytes32 jobId) external nonReentrant {
        JobTypes.Job memory job = registry.getJob(jobId);
        _onlyWorker(job);
        _requireState(job, JobTypes.JobState.Funded);
        _ensureBeforeWorkDeadline(job);
        if (!assignmentAccepted[jobId]) {
            revert ProtocolErrors.WorkerNotLocked(jobId);
        }
        registry.setState(jobId, JobTypes.JobState.InProgress);
    }

    function submitResult(bytes32 jobId, bytes32 resultHash, bytes calldata proof)
        external
        nonReentrant
    {
        JobTypes.Job memory job = registry.getJob(jobId);
        _onlyWorker(job);
        _requireState(job, JobTypes.JobState.InProgress);
        if (block.timestamp > job.terms.workDeadline) {
            revert ProtocolErrors.DeadlinePassed(job.terms.workDeadline);
        }
        if (resultHash == bytes32(0)) {
            revert ProtocolErrors.InvalidValue();
        }
        resultHashes[jobId] = resultHash;
        evidenceHashes[jobId] = keccak256(proof);
        registry.setState(jobId, JobTypes.JobState.Submitted);
    }

    function verifyResult(bytes32 jobId) external nonReentrant returns (bool accepted) {
        JobTypes.Job memory job = registry.getJob(jobId);
        _requireState(job, JobTypes.JobState.Submitted);
        accepted = IVerifierModule(job.modules.verifier).verify(jobId, job, resultHashes[jobId]);
        if (accepted) {
            registry.setState(jobId, JobTypes.JobState.Verifying);
            verifiedAt[jobId] = block.timestamp;
        } else {
            rejectedAt[jobId] = block.timestamp;
            registry.setState(jobId, JobTypes.JobState.Disputed);
        }
    }

    function getDispute(bytes32 jobId) external view returns (JobTypes.Dispute memory) {
        JobTypes.Dispute memory dispute = disputes[jobId];
        if (dispute.openedBy == address(0)) {
            revert ProtocolErrors.UnknownDispute(jobId);
        }
        return dispute;
    }

    function openDispute(
        bytes32 jobId,
        bytes32 claimHash,
        bytes32 evidenceHash,
        string calldata evidenceURI
    ) external nonReentrant {
        JobTypes.Job memory job = registry.getJob(jobId);
        _onlyParty(job);
        if (claimHash == bytes32(0) || evidenceHash == bytes32(0) || bytes(evidenceURI).length == 0) {
            revert ProtocolErrors.InvalidEvidence();
        }
        if (disputes[jobId].openedBy != address(0)) {
            revert ProtocolErrors.DuplicateDispute(jobId);
        }

        uint256 challengeDeadline;
        if (job.state == JobTypes.JobState.Verifying) {
            challengeDeadline = verifiedAt[jobId] + job.terms.challengeDeadlineSeconds;
        } else if (job.state == JobTypes.JobState.Disputed && rejectedAt[jobId] != 0) {
            challengeDeadline = rejectedAt[jobId] + job.terms.challengeDeadlineSeconds;
        } else {
            revert ProtocolErrors.InvalidState(job.state);
        }
        if (block.timestamp > challengeDeadline) {
            revert ProtocolErrors.DeadlinePassed(challengeDeadline);
        }

        uint256 resolutionDeadline = block.timestamp + job.terms.challengeDeadlineSeconds;
        if (resolutionDeadline > type(uint64).max) {
            revert ProtocolErrors.InvalidValue();
        }
        disputes[jobId] = JobTypes.Dispute({
            openedBy: msg.sender,
            openedAt: uint64(block.timestamp),
            resolutionDeadline: uint64(resolutionDeadline),
            claimHash: claimHash,
            evidenceHash: evidenceHash,
            evidenceURI: evidenceURI,
            resolved: false
        });
        if (job.state == JobTypes.JobState.Verifying) {
            registry.setState(jobId, JobTypes.JobState.Disputed);
        }
        emit DisputeOpened(
            jobId,
            msg.sender,
            claimHash,
            evidenceHash,
            evidenceURI,
            uint64(resolutionDeadline)
        );
    }

    function addDisputeEvidence(bytes32 jobId, bytes32 evidenceHash, string calldata evidenceURI)
        external
        nonReentrant
    {
        JobTypes.Job memory job = registry.getJob(jobId);
        _onlyParty(job);
        JobTypes.Dispute storage dispute = disputes[jobId];
        if (dispute.openedBy == address(0)) {
            revert ProtocolErrors.UnknownDispute(jobId);
        }
        if (dispute.resolved) {
            revert ProtocolErrors.DisputeAlreadyResolved(jobId);
        }
        if (block.timestamp > dispute.resolutionDeadline) {
            revert ProtocolErrors.DeadlinePassed(dispute.resolutionDeadline);
        }
        if (evidenceHash == bytes32(0) || bytes(evidenceURI).length == 0) {
            revert ProtocolErrors.InvalidEvidence();
        }
        dispute.evidenceHash = evidenceHash;
        dispute.evidenceURI = evidenceURI;
        emit DisputeEvidenceAdded(jobId, msg.sender, evidenceHash, evidenceURI);
    }

    function acceptResult(bytes32 jobId) external nonReentrant {
        JobTypes.Job memory job = registry.getJob(jobId);
        _onlyClient(job);
        _requireState(job, JobTypes.JobState.Verifying);
        _settle(jobId, job);
    }

    function resolveDispute(bytes32 jobId) public nonReentrant {
        JobTypes.Job memory job = registry.getJob(jobId);
        _requireState(job, JobTypes.JobState.Disputed);
        JobTypes.Dispute storage dispute = disputes[jobId];
        if (dispute.openedBy == address(0)) {
            revert ProtocolErrors.UnknownDispute(jobId);
        }
        if (dispute.resolved) {
            revert ProtocolErrors.DisputeAlreadyResolved(jobId);
        }
        if (block.timestamp > dispute.resolutionDeadline) {
            revert ProtocolErrors.ResolutionWindowExpired(dispute.resolutionDeadline);
        }

        (JobTypes.DisputeRuling memory ruling, bool exists) =
            IDisputeModule(job.modules.dispute).getRuling(jobId);
        if (!exists) {
            revert ProtocolErrors.MissingRuling(jobId);
        }
        uint256 awardBps = uint256(ruling.clientAwardBps) + uint256(ruling.workerAwardBps);
        if (awardBps != BPS_DENOMINATOR) {
            revert ProtocolErrors.InvalidBps(awardBps);
        }
        if (ruling.clientBondSlashBps > BPS_DENOMINATOR) {
            revert ProtocolErrors.InvalidBps(ruling.clientBondSlashBps);
        }
        if (ruling.workerBondSlashBps > BPS_DENOMINATOR) {
            revert ProtocolErrors.InvalidBps(ruling.workerBondSlashBps);
        }
        if (ruling.rulingHash == bytes32(0)) {
            revert ProtocolErrors.InvalidRuling(jobId);
        }

        JobTypes.LockedBalance memory locked = vault.balanceOfJob(jobId);
        uint256 clientPayment =
            Math.mulDiv(locked.paymentAmount, ruling.clientAwardBps, BPS_DENOMINATOR);
        uint256 workerPaymentGross = locked.paymentAmount - clientPayment;
        uint256 clientBondSlash =
            Math.mulDiv(locked.clientBond, ruling.clientBondSlashBps, BPS_DENOMINATOR);
        uint256 workerBondSlash =
            Math.mulDiv(locked.workerBond, ruling.workerBondSlashBps, BPS_DENOMINATOR);
        uint256 fee = IFeeModule(job.modules.fee).quoteFee(workerPaymentGross, false);
        if (fee > workerPaymentGross) {
            revert ProtocolErrors.InvalidAllocation(jobId);
        }

        JobTypes.Settlement memory settlement = JobTypes.Settlement({
            workerRecipient: job.worker,
            workerPayment: workerPaymentGross - fee + clientBondSlash,
            clientRecipient: job.client,
            clientRefund: clientPayment + locked.clientBond - clientBondSlash + workerBondSlash,
            workerBondRecipient: job.worker,
            workerBondRefund: locked.workerBond - workerBondSlash,
            treasury: treasury,
            treasuryFee: fee
        });
        bytes32 settlementHash = _settlementHash(settlement);

        dispute.resolved = true;
        vault.settle(jobId, settlement);
        registry.setState(jobId, JobTypes.JobState.Settled);
        emit DisputeResolved(jobId, ruling.rulingHash, settlementHash);
        _recordReceipt(
            jobId,
            job,
            JobTypes.JobState.Settled,
            fee,
            dispute.claimHash,
            dispute.evidenceHash,
            ruling.rulingHash,
            settlementHash
        );
    }

    function timeoutDispute(bytes32 jobId) public nonReentrant {
        JobTypes.Job memory job = registry.getJob(jobId);
        _requireState(job, JobTypes.JobState.Disputed);
        JobTypes.Dispute storage dispute = disputes[jobId];
        bytes32 claimHash;
        bytes32 disputeEvidenceHash;

        if (dispute.openedBy != address(0)) {
            if (dispute.resolved) {
                revert ProtocolErrors.DisputeAlreadyResolved(jobId);
            }
            uint256 resolutionDeadline = dispute.resolutionDeadline;
            if (block.timestamp <= resolutionDeadline) {
                revert ProtocolErrors.DeadlineNotReached(resolutionDeadline + 1);
            }
            dispute.resolved = true;
            claimHash = dispute.claimHash;
            disputeEvidenceHash = dispute.evidenceHash;
        } else {
            uint256 rejectionTimestamp = rejectedAt[jobId];
            if (rejectionTimestamp == 0) {
                revert ProtocolErrors.UnknownDispute(jobId);
            }
            uint256 openingDeadline =
                rejectionTimestamp + job.terms.challengeDeadlineSeconds;
            if (block.timestamp <= openingDeadline) {
                revert ProtocolErrors.DeadlineNotReached(openingDeadline + 1);
            }
        }

        JobTypes.LockedBalance memory locked = vault.balanceOfJob(jobId);
        JobTypes.Settlement memory settlement = JobTypes.Settlement({
            workerRecipient: job.worker,
            workerPayment: 0,
            clientRecipient: job.client,
            clientRefund: locked.paymentAmount + locked.clientBond,
            workerBondRecipient: job.worker,
            workerBondRefund: locked.workerBond,
            treasury: address(0),
            treasuryFee: 0
        });
        bytes32 settlementHash = _settlementHash(settlement);

        vault.refund(jobId, job.client);
        registry.setState(jobId, JobTypes.JobState.Refunded);
        emit DisputeTimedOut(jobId, settlementHash);
        _recordReceipt(
            jobId,
            job,
            JobTypes.JobState.Refunded,
            0,
            claimHash,
            disputeEvidenceHash,
            bytes32(0),
            settlementHash
        );
    }

    function settleAfterChallengeWindow(bytes32 jobId) external nonReentrant {
        JobTypes.Job memory job = registry.getJob(jobId);
        _requireState(job, JobTypes.JobState.Verifying);
        uint256 deadline = verifiedAt[jobId] + job.terms.challengeDeadlineSeconds;
        if (verifiedAt[jobId] == 0 || block.timestamp < deadline) {
            revert ProtocolErrors.DeadlineNotReached(deadline);
        }
        _settle(jobId, job);
    }

    function refundExpired(bytes32 jobId) external nonReentrant {
        JobTypes.Job memory job = registry.getJob(jobId);
        if (job.state != JobTypes.JobState.Funded && job.state != JobTypes.JobState.InProgress) {
            revert ProtocolErrors.InvalidState(job.state);
        }
        if (block.timestamp <= job.terms.workDeadline) {
            revert ProtocolErrors.DeadlineNotReached(job.terms.workDeadline + 1);
        }
        vault.refund(jobId, job.client);
        registry.setState(jobId, JobTypes.JobState.Refunded);
        _recordReceipt(
            jobId,
            job,
            JobTypes.JobState.Refunded,
            0,
            bytes32(0),
            bytes32(0),
            bytes32(0),
            bytes32(0)
        );
    }

    function _settle(bytes32 jobId, JobTypes.Job memory job) private {
        JobTypes.Settlement memory settlement =
            IPaymentModule(job.modules.payment).quoteSettlement(jobId, job);
        uint256 fee = IFeeModule(job.modules.fee).quoteFee(settlement.workerPayment, false);
        if (fee > settlement.workerPayment) {
            revert ProtocolErrors.InvalidAllocation(jobId);
        }
        settlement.workerPayment -= fee;
        settlement.treasury = treasury;
        settlement.treasuryFee += fee;
        vault.settle(jobId, settlement);
        registry.setState(jobId, JobTypes.JobState.Settled);
        _recordReceipt(
            jobId,
            job,
            JobTypes.JobState.Settled,
            settlement.treasuryFee,
            bytes32(0),
            bytes32(0),
            bytes32(0),
            bytes32(0)
        );
    }

    function _recordReceipt(
        bytes32 jobId,
        JobTypes.Job memory job,
        JobTypes.JobState terminalState,
        uint256 treasuryFee,
        bytes32 disputeClaimHash,
        bytes32 disputeEvidenceHash,
        bytes32 rulingHash,
        bytes32 settlementHash
    ) private {
        receipts.recordReceipt(
            jobId,
            JobTypes.SettlementReceipt({
                jobId: jobId,
                terminalState: terminalState,
                paymentAmount: job.terms.paymentAmount,
                treasuryFee: treasuryFee,
                clientBond: job.terms.clientBond,
                workerBond: job.terms.workerBond,
                resultHash: resultHashes[jobId],
                evidenceHash: evidenceHashes[jobId],
                timestamp: uint64(block.timestamp),
                disputeClaimHash: disputeClaimHash,
                disputeEvidenceHash: disputeEvidenceHash,
                rulingHash: rulingHash,
                settlementHash: settlementHash
            })
        );
    }

    function _settlementHash(JobTypes.Settlement memory settlement)
        private
        pure
        returns (bytes32)
    {
        return keccak256(abi.encode(settlement));
    }

    function _validateModules(JobTypes.ModuleSet calldata modules) private view {
        _validateModule(modules.assignment, ASSIGNMENT_TYPE);
        _validateModule(modules.payment, PAYMENT_TYPE);
        _validateModule(modules.verifier, VERIFIER_TYPE);
        _validateModule(modules.dispute, DISPUTE_TYPE);
        try IDisputeModule(modules.dispute).getRuling(bytes32(0)) returns (
            JobTypes.DisputeRuling memory, bool
        ) {}
        catch {
            revert ProtocolErrors.InvalidModule(modules.dispute);
        }
        _validateModule(modules.bond, BOND_TYPE);
        _validateModule(modules.fee, FEE_TYPE);
    }

    function _validateCanonicalTerms(JobTypes.CanonicalJobTerms calldata terms) private pure {
        if (
            keccak256(bytes(terms.schema)) != JOB_SCHEMA_HASH || bytes(terms.jobType).length == 0
                || bytes(terms.verificationMethod).length == 0 || bytes(terms.spec.blobId).length == 0
                || bytes(terms.spec.schema).length == 0 || terms.spec.contentHash == bytes32(0)
                || terms.spec.accessPolicyHash == bytes32(0)
        ) {
            revert ProtocolErrors.InvalidValue();
        }
    }

    function _validateModule(address module, bytes32 expectedType) private view {
        if (module.code.length == 0) {
            revert ProtocolErrors.InvalidModule(module);
        }
        bytes32 actualType;
        uint32 actualVersion;
        try IProtocolModule(module).moduleType() returns (bytes32 value) {
            actualType = value;
        } catch {
            revert ProtocolErrors.InvalidModule(module);
        }
        try IProtocolModule(module).moduleVersion() returns (uint32 value) {
            actualVersion = value;
        } catch {
            revert ProtocolErrors.InvalidModule(module);
        }
        if (actualType != expectedType || actualVersion != SUPPORTED_MODULE_VERSION) {
            revert ProtocolErrors.UnsupportedModule(module, actualType, actualVersion);
        }
    }

    function _onlyClient(JobTypes.Job memory job) private view {
        if (msg.sender != job.client) {
            revert ProtocolErrors.Unauthorized(msg.sender);
        }
    }

    function _onlyWorker(JobTypes.Job memory job) private view {
        if (msg.sender != job.worker) {
            revert ProtocolErrors.Unauthorized(msg.sender);
        }
    }

    function _onlyParty(JobTypes.Job memory job) private view {
        if (msg.sender != job.client && msg.sender != job.worker) {
            revert ProtocolErrors.Unauthorized(msg.sender);
        }
    }

    function _requireState(JobTypes.Job memory job, JobTypes.JobState expected) private pure {
        if (job.state != expected) {
            revert ProtocolErrors.InvalidState(job.state);
        }
    }

    function _ensureBeforeWorkDeadline(JobTypes.Job memory job) private view {
        if (block.timestamp > job.terms.workDeadline) {
            revert ProtocolErrors.DeadlinePassed(job.terms.workDeadline);
        }
    }
}
