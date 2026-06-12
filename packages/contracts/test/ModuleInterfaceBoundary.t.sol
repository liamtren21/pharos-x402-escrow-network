// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";

import {IDisputeModule} from "../contracts/interfaces/IDisputeModule.sol";
import {IVerifierModule} from "../contracts/interfaces/IVerifierModule.sol";
import {JobTypes} from "../contracts/libraries/JobTypes.sol";

contract ReadOnlyVerifier is IVerifierModule {
    function moduleType() external pure returns (bytes32) {
        return keccak256("verifier");
    }

    function moduleVersion() external pure returns (uint32) {
        return 1;
    }

    function verify(bytes32, JobTypes.Job calldata, bytes32) external pure returns (bool) {
        return true;
    }
}

contract ReadOnlyDispute is IDisputeModule {
    function moduleType() external pure returns (bytes32) {
        return keccak256("dispute");
    }

    function moduleVersion() external pure returns (uint32) {
        return 1;
    }

    function rule(bytes32, JobTypes.Job calldata)
        external
        pure
        returns (JobTypes.DisputeRuling memory ruling)
    {
        ruling.rulingHash = keccak256("read-only-ruling");
    }
}

contract ModuleInterfaceBoundaryTest is Test {
    function test_VerifierAndDisputeMethodsAreReadOnly() public {
        IVerifierModule verifier = IVerifierModule(address(new ReadOnlyVerifier()));
        IDisputeModule dispute = IDisputeModule(address(new ReadOnlyDispute()));

        function(bytes32, JobTypes.Job memory, bytes32) external view returns (bool) verify =
            verifier.verify;
        function(bytes32, JobTypes.Job memory)
            external
            view
            returns (JobTypes.DisputeRuling memory) rule = dispute.rule;

        JobTypes.Job memory job;
        assertTrue(verify(bytes32(0), job, bytes32(0)));
        assertEq(rule(bytes32(0), job).rulingHash, keccak256("read-only-ruling"));
    }
}
