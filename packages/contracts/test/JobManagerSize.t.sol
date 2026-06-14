// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";

import {JobManager} from "../contracts/core/JobManager.sol";

contract JobManagerSizeTest is Test {
    uint256 internal constant MAX_RUNTIME_BYTES = 21_500;
    uint256 internal constant MAX_INITCODE_BYTES = 45_000;

    function test_JobManagerBytecodeKeepsDeploymentHeadroom() public {
        JobManager manager = new JobManager(address(0x4000));

        assertLe(address(manager).code.length, MAX_RUNTIME_BYTES);
        assertLe(type(JobManager).creationCode.length, MAX_INITCODE_BYTES);
    }
}
