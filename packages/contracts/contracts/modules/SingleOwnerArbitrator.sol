// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ProtocolErrors} from "../libraries/ProtocolErrors.sol";

/// @notice Testnet 1-of-1 executor used to exercise contract-based dispute rulings.
contract SingleOwnerArbitrator {
    address public immutable owner;

    event Executed(address indexed target, uint256 value, bytes data, bytes result);

    constructor(address owner_) {
        if (owner_ == address(0)) revert ProtocolErrors.ZeroAddress();
        owner = owner_;
    }

    function execute(address target, bytes calldata data)
        external
        payable
        returns (bytes memory result)
    {
        if (msg.sender != owner) revert ProtocolErrors.Unauthorized(msg.sender);
        if (target == address(0)) revert ProtocolErrors.ZeroAddress();

        bool success;
        (success, result) = target.call{value: msg.value}(data);
        if (!success) {
            assembly ("memory-safe") {
                revert(add(result, 0x20), mload(result))
            }
        }

        emit Executed(target, msg.value, data, result);
    }
}
