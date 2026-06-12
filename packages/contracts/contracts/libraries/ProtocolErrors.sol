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
}
