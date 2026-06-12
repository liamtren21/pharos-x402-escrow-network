// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

import {IFeeModule} from "../interfaces/IFeeModule.sol";

contract FlatFee is IFeeModule {
    bytes32 public constant MODULE_TYPE = keccak256("PHAROS_FEE_FLAT");
    uint32 public constant MODULE_VERSION = 1;
    uint256 public constant FEE_BPS = 100;
    uint256 public constant BPS_DENOMINATOR = 10_000;

    function moduleType() external pure returns (bytes32) {
        return MODULE_TYPE;
    }

    function moduleVersion() external pure returns (uint32) {
        return MODULE_VERSION;
    }

    function quoteFee(uint256 workerPayment, bool isRefund) external pure returns (uint256) {
        return isRefund ? 0 : Math.mulDiv(workerPayment, FEE_BPS, BPS_DENOMINATOR);
    }
}
