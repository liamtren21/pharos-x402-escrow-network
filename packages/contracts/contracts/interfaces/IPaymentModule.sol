// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IProtocolModule} from "./IProtocolModule.sol";
import {JobTypes} from "../libraries/JobTypes.sol";

interface IPaymentModule is IProtocolModule {
    function quoteSettlement(bytes32 jobId, JobTypes.Job calldata job)
        external
        view
        returns (JobTypes.Settlement memory);
}
