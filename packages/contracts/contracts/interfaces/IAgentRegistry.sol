// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

interface IAgentRegistry {
    struct AgentProfile {
        address operator;
        bytes32 metadataHash;
        bytes32 endpointHash;
        bool active;
        uint64 version;
    }

    function getAgent(bytes32 agentId) external view returns (AgentProfile memory);
    function hasCapability(bytes32 agentId, bytes32 capabilityHash) external view returns (bool);
}
