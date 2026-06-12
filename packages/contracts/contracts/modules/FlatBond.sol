// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

import {IBondModule} from "../interfaces/IBondModule.sol";
import {ProtocolErrors} from "../libraries/ProtocolErrors.sol";

contract FlatBond is IBondModule {
    bytes32 public constant MODULE_TYPE = keccak256("PHAROS_BOND_FLAT");
    uint32 public constant MODULE_VERSION = 1;
    uint256 public constant BPS_DENOMINATOR = 10_000;

    uint16 public immutable clientBondBps;
    uint16 public immutable workerBondBps;

    constructor(uint16 clientBondBps_, uint16 workerBondBps_) {
        if (clientBondBps_ > BPS_DENOMINATOR || workerBondBps_ > BPS_DENOMINATOR) {
            revert ProtocolErrors.InvalidValue();
        }
        clientBondBps = clientBondBps_;
        workerBondBps = workerBondBps_;
    }

    function moduleType() external pure returns (bytes32) {
        return MODULE_TYPE;
    }

    function moduleVersion() external pure returns (uint32) {
        return MODULE_VERSION;
    }

    function quoteBonds(uint256 paymentAmount)
        external
        view
        returns (uint256 clientBond, uint256 workerBond)
    {
        clientBond = Math.mulDiv(paymentAmount, clientBondBps, BPS_DENOMINATOR);
        workerBond = Math.mulDiv(paymentAmount, workerBondBps, BPS_DENOMINATOR);
    }
}
