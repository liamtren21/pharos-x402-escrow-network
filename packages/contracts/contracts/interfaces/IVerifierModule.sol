// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IProtocolModule} from "./IProtocolModule.sol";
import {JobTypes} from "../libraries/JobTypes.sol";

interface IVerifierModule is IProtocolModule {
    function verify(bytes32 jobId, JobTypes.Job calldata job, bytes32 artifactHash)
        external
        view
        returns (bool);
}
