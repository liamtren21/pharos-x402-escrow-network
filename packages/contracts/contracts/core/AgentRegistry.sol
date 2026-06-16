// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

import {IAgentRegistry} from "../interfaces/IAgentRegistry.sol";
import {ProtocolErrors} from "../libraries/ProtocolErrors.sol";

contract AgentRegistry is Ownable2Step, IAgentRegistry {
    mapping(bytes32 agentId => AgentProfile profile) private agents;
    mapping(bytes32 agentId => bool exists) private existingAgents;
    mapping(bytes32 agentId => address operator) public pendingOperator;
    mapping(bytes32 agentId => bytes32[] capabilities) private agentCapabilities;
    mapping(bytes32 agentId => mapping(bytes32 capability => bool enabled)) private capabilities;
    mapping(bytes32 agentId => mapping(bytes32 capability => bool known)) private knownCapabilities;

    event AgentRegistered(
        bytes32 indexed agentId,
        address indexed operator,
        bytes32 metadataHash,
        bytes32 endpointHash,
        uint64 version
    );
    event AgentProfileUpdated(
        bytes32 indexed agentId, bytes32 metadataHash, bytes32 endpointHash, uint64 version
    );
    event AgentActiveChanged(bytes32 indexed agentId, bool active, uint64 version);
    event AgentCapabilitySet(bytes32 indexed agentId, bytes32 indexed capabilityHash, bool enabled);
    event AgentOperatorProposed(bytes32 indexed agentId, address indexed currentOperator, address indexed nextOperator);
    event AgentOperatorChanged(bytes32 indexed agentId, address indexed previousOperator, address indexed nextOperator, uint64 version);

    constructor(address initialOwner) Ownable(initialOwner) {}

    function register(
        bytes32 agentId,
        bytes32 metadataHash,
        bytes32 endpointHash,
        bytes32[] calldata capabilityHashes
    ) external {
        if (
            agentId == bytes32(0) || metadataHash == bytes32(0) || endpointHash == bytes32(0)
                || existingAgents[agentId]
        ) {
            revert ProtocolErrors.InvalidValue();
        }
        existingAgents[agentId] = true;
        agents[agentId] = AgentProfile({
            operator: msg.sender,
            metadataHash: metadataHash,
            endpointHash: endpointHash,
            active: true,
            version: 1
        });
        emit AgentRegistered(agentId, msg.sender, metadataHash, endpointHash, 1);
        for (uint256 i = 0; i < capabilityHashes.length; i++) {
            _setCapability(agentId, capabilityHashes[i], true);
        }
    }

    function updateProfile(bytes32 agentId, bytes32 metadataHash, bytes32 endpointHash) external {
        AgentProfile storage profile = _onlyOperator(agentId);
        if (metadataHash == bytes32(0) || endpointHash == bytes32(0)) {
            revert ProtocolErrors.InvalidValue();
        }
        profile.metadataHash = metadataHash;
        profile.endpointHash = endpointHash;
        profile.version++;
        emit AgentProfileUpdated(agentId, metadataHash, endpointHash, profile.version);
    }

    function setActive(bytes32 agentId, bool active) external {
        AgentProfile storage profile = _onlyOperator(agentId);
        profile.active = active;
        profile.version++;
        emit AgentActiveChanged(agentId, active, profile.version);
    }

    function adminDeactivate(bytes32 agentId) external onlyOwner {
        AgentProfile storage profile = _getAgent(agentId);
        profile.active = false;
        profile.version++;
        emit AgentActiveChanged(agentId, false, profile.version);
    }

    function setCapability(bytes32 agentId, bytes32 capabilityHash, bool enabled) external {
        _onlyOperator(agentId);
        _setCapability(agentId, capabilityHash, enabled);
    }

    function proposeOperator(bytes32 agentId, address nextOperator) external {
        AgentProfile storage profile = _onlyOperator(agentId);
        if (nextOperator == address(0) || nextOperator == profile.operator) {
            revert ProtocolErrors.InvalidValue();
        }
        pendingOperator[agentId] = nextOperator;
        emit AgentOperatorProposed(agentId, profile.operator, nextOperator);
    }

    function acceptOperator(bytes32 agentId) external {
        AgentProfile storage profile = _getAgent(agentId);
        if (pendingOperator[agentId] != msg.sender) {
            revert ProtocolErrors.Unauthorized(msg.sender);
        }
        address previous = profile.operator;
        profile.operator = msg.sender;
        profile.version++;
        delete pendingOperator[agentId];
        emit AgentOperatorChanged(agentId, previous, msg.sender, profile.version);
    }

    function getAgent(bytes32 agentId) external view returns (AgentProfile memory) {
        return _getAgent(agentId);
    }

    function capabilityCount(bytes32 agentId) external view returns (uint256) {
        _getAgent(agentId);
        return agentCapabilities[agentId].length;
    }

    function hasCapability(bytes32 agentId, bytes32 capabilityHash) external view returns (bool) {
        return capabilities[agentId][capabilityHash];
    }

    function _setCapability(bytes32 agentId, bytes32 capabilityHash, bool enabled) private {
        if (capabilityHash == bytes32(0) || capabilities[agentId][capabilityHash] == enabled) {
            revert ProtocolErrors.InvalidValue();
        }
        capabilities[agentId][capabilityHash] = enabled;
        if (enabled && !knownCapabilities[agentId][capabilityHash]) {
            knownCapabilities[agentId][capabilityHash] = true;
            agentCapabilities[agentId].push(capabilityHash);
        }
        emit AgentCapabilitySet(agentId, capabilityHash, enabled);
    }

    function _onlyOperator(bytes32 agentId) private view returns (AgentProfile storage profile) {
        profile = _getAgent(agentId);
        if (profile.operator != msg.sender) {
            revert ProtocolErrors.Unauthorized(msg.sender);
        }
    }

    function _getAgent(bytes32 agentId) private view returns (AgentProfile storage profile) {
        if (!existingAgents[agentId]) {
            revert ProtocolErrors.InvalidValue();
        }
        return agents[agentId];
    }
}
