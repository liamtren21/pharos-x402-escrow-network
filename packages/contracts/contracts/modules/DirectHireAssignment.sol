// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IAssignmentModule} from "../interfaces/IAssignmentModule.sol";
import {JobTypes} from "../libraries/JobTypes.sol";
import {ProtocolErrors} from "../libraries/ProtocolErrors.sol";

contract DirectHireAssignment is IAssignmentModule {
    bytes32 public constant MODULE_TYPE = keccak256("PHAROS_ASSIGNMENT_DIRECT_HIRE");
    uint32 public constant MODULE_VERSION = 1;

    address public immutable selectedWorker;

    constructor(address selectedWorker_) {
        if (selectedWorker_ == address(0)) {
            revert ProtocolErrors.ZeroAddress();
        }
        selectedWorker = selectedWorker_;
    }

    function moduleType() external pure returns (bytes32) {
        return MODULE_TYPE;
    }

    function moduleVersion() external pure returns (uint32) {
        return MODULE_VERSION;
    }

    function validateAssignment(bytes32, JobTypes.Job calldata, address worker)
        external
        view
        returns (bool)
    {
        return worker == selectedWorker;
    }
}
