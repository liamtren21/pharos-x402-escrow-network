// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IVerifierModule} from "../interfaces/IVerifierModule.sol";
import {JobTypes} from "../libraries/JobTypes.sol";
import {ProtocolErrors} from "../libraries/ProtocolErrors.sol";

contract StaticContentVerifier is IVerifierModule {
    bytes32 public constant MODULE_TYPE = keccak256("PHAROS_VERIFIER_STATIC_CONTENT");
    uint32 public constant MODULE_VERSION = 1;

    bytes32 public immutable expectedArtifactHash;

    constructor(bytes32 expectedArtifactHash_) {
        if (expectedArtifactHash_ == bytes32(0)) {
            revert ProtocolErrors.InvalidValue();
        }
        expectedArtifactHash = expectedArtifactHash_;
    }

    function moduleType() external pure returns (bytes32) {
        return MODULE_TYPE;
    }

    function moduleVersion() external pure returns (uint32) {
        return MODULE_VERSION;
    }

    function verify(bytes32, JobTypes.Job calldata, bytes32 artifactHash)
        external
        view
        returns (bool)
    {
        return artifactHash == expectedArtifactHash;
    }
}
