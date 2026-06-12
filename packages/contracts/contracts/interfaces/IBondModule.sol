// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IProtocolModule} from "./IProtocolModule.sol";

interface IBondModule is IProtocolModule {
    function quoteBonds(uint256 paymentAmount)
        external
        view
        returns (uint256 clientBond, uint256 workerBond);
}
