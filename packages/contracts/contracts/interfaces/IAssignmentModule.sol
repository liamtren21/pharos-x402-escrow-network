// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IProtocolModule} from "./IProtocolModule.sol";
import {JobTypes} from "../libraries/JobTypes.sol";

interface IAssignmentModule is IProtocolModule {
    function validateAssignment(bytes32 jobId, JobTypes.Job calldata job, address worker)
        external
        view
        returns (bool);
}
