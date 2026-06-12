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
}
