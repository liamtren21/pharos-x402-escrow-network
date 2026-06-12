// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

interface IProtocolModule {
    function moduleType() external pure returns (bytes32);
    function moduleVersion() external pure returns (uint32);
}
