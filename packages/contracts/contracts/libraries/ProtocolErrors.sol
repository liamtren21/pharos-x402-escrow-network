// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {JobTypes} from "./JobTypes.sol";

library ProtocolErrors {
    error Unauthorized(address caller);
    error ZeroAddress();
    error InvalidValue();
    error UnknownJob(bytes32 jobId);
    error DuplicateJob(bytes32 jobId);
    error InvalidState(JobTypes.JobState state);
    error ModulesFrozen(bytes32 jobId);
    error InvalidModuleSet();
    error InvalidToken(address token);
    error ClientFundsAlreadyLocked(bytes32 jobId);
    error WorkerAlreadyLocked(bytes32 jobId);
    error WorkerNotLocked(bytes32 jobId);
    error JobAlreadyFinalized(bytes32 jobId);
    error TokenMismatch(address expected, address actual);
    error WrongClient(address expected, address actual);
    error InvalidRecipient(address recipient);
    error InvalidAllocation(bytes32 jobId);
    error InvalidBalanceDelta(uint256 expected, uint256 actual);
    error InsufficientTokenBalance(address token, uint256 balance, uint256 liability);
    error InvalidTermsCommitment(bytes32 expected, bytes32 actual);
    error InvalidModule(address module);
    error UnsupportedModule(address module, bytes32 moduleType, uint32 moduleVersion);
    error DeadlineNotReached(uint256 deadline);
    error DeadlinePassed(uint256 deadline);
    error VerificationRejected(bytes32 jobId);
    error InvalidSignature(address signer);
    error InvalidNonce(address signer, uint256 expected, uint256 actual);
    error DuplicateReceipt(bytes32 jobId);
    error UnknownReceipt(bytes32 jobId);
    error DuplicateDispute(bytes32 jobId);
    error UnknownDispute(bytes32 jobId);
    error DisputeAlreadyResolved(bytes32 jobId);
    error InvalidEvidence();
    error InvalidBps(uint256 value);
    error InvalidRuling(bytes32 jobId);
    error MissingRuling(bytes32 jobId);
    error RulingAlreadySubmitted(bytes32 jobId);
    error ResolutionWindowExpired(uint256 deadline);
}
