// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";

import {JobManager} from "../contracts/core/JobManager.sol";

contract JobManagerSizeTest is Test {
    uint256 internal constant MAX_RUNTIME_BYTES = 21_500;
    uint256 internal constant MAX_INITCODE_BYTES = 45_000;
    uint256 internal constant EIP3860_MAX_INITCODE_BYTES = 49_152;

    function test_JobManagerBytecodeKeepsDeploymentHeadroom() public {
        address treasury = address(0x4000);
        JobManager manager = new JobManager(treasury);
        bytes memory fullInitcode =
            bytes.concat(type(JobManager).creationCode, abi.encode(treasury));

        emit log_named_uint("JobManager runtime bytes", address(manager).code.length);
        emit log_named_uint("JobManager initcode bytes", fullInitcode.length);
        assertLe(address(manager).code.length, MAX_RUNTIME_BYTES);
        assertEq(fullInitcode.length, type(JobManager).creationCode.length + 32);
        assertLe(fullInitcode.length, MAX_INITCODE_BYTES);
        assertLe(fullInitcode.length, EIP3860_MAX_INITCODE_BYTES);
    }
}
