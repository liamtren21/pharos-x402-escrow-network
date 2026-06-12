// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IProtocolModule} from "./IProtocolModule.sol";

interface IFeeModule is IProtocolModule {
    function quoteFee(uint256 workerPayment, bool isRefund) external view returns (uint256);
}
