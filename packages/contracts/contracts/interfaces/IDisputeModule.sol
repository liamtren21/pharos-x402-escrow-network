// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IProtocolModule} from "./IProtocolModule.sol";
import {JobTypes} from "../libraries/JobTypes.sol";

interface IDisputeModule is IProtocolModule {
    function getRuling(bytes32 jobId)
        external
        view
        returns (JobTypes.DisputeRuling memory ruling, bool exists);
}
