// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IDisputeModule} from "../interfaces/IDisputeModule.sol";
import {JobTypes} from "../libraries/JobTypes.sol";

contract DesignatedDispute is IDisputeModule {
    bytes32 public constant MODULE_TYPE = keccak256("PHAROS_DISPUTE_DESIGNATED");
    uint32 public constant MODULE_VERSION = 1;

    function moduleType() external pure returns (bytes32) {
        return MODULE_TYPE;
    }

    function moduleVersion() external pure returns (uint32) {
        return MODULE_VERSION;
    }

    function getRuling(bytes32)
        external
        pure
        returns (JobTypes.DisputeRuling memory ruling, bool exists)
    {
        ruling = JobTypes.DisputeRuling({
            clientAwardBps: 0,
            workerAwardBps: 0,
            clientBondSlashBps: 0,
            workerBondSlashBps: 0,
            rulingHash: bytes32(0)
        });
        exists = false;
    }
}
