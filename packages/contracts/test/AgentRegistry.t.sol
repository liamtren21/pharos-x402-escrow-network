// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";

import {AgentRegistry} from "../contracts/core/AgentRegistry.sol";
import {ProtocolErrors} from "../contracts/libraries/ProtocolErrors.sol";

contract AgentRegistryTest is Test {
    address internal constant ADMIN = address(0x1000);
    address internal constant OPERATOR = address(0x2000);
    address internal constant NEXT_OPERATOR = address(0x3000);
    bytes32 internal constant AGENT_ID = keccak256("agent");
    bytes32 internal constant METADATA = keccak256("metadata");
    bytes32 internal constant ENDPOINT = keccak256("endpoint");

    AgentRegistry internal registry;

    function setUp() public {
        registry = new AgentRegistry(ADMIN);
    }

    function test_RegisterUpdateAndDeactivateProfile() public {
        bytes32[] memory capabilities = new bytes32[](2);
        capabilities[0] = keccak256("audit");
        capabilities[1] = keccak256("execution");

        vm.prank(OPERATOR);
        registry.register(AGENT_ID, METADATA, ENDPOINT, capabilities);

        AgentRegistry.AgentProfile memory profile = registry.getAgent(AGENT_ID);
        assertEq(profile.operator, OPERATOR);
        assertEq(profile.metadataHash, METADATA);
        assertEq(profile.endpointHash, ENDPOINT);
        assertTrue(profile.active);
        assertEq(profile.version, 1);
        assertEq(registry.capabilityCount(AGENT_ID), 2);
        assertTrue(registry.hasCapability(AGENT_ID, capabilities[0]));

        vm.prank(OPERATOR);
        registry.updateProfile(AGENT_ID, keccak256("metadata-2"), keccak256("endpoint-2"));
        vm.prank(OPERATOR);
        registry.setActive(AGENT_ID, false);

        profile = registry.getAgent(AGENT_ID);
        assertFalse(profile.active);
        assertEq(profile.version, 3);
    }

    function test_TwoStepOperatorRotation() public {
        bytes32[] memory capabilities = new bytes32[](0);
        vm.prank(OPERATOR);
        registry.register(AGENT_ID, METADATA, ENDPOINT, capabilities);

        vm.prank(OPERATOR);
        registry.proposeOperator(AGENT_ID, NEXT_OPERATOR);
        vm.prank(NEXT_OPERATOR);
        registry.acceptOperator(AGENT_ID);

        assertEq(registry.getAgent(AGENT_ID).operator, NEXT_OPERATOR);
        assertEq(registry.pendingOperator(AGENT_ID), address(0));
    }

    function test_ReenablingCapabilityDoesNotDuplicateCapabilityList() public {
        bytes32 capability = keccak256("audit");
        bytes32[] memory capabilities = new bytes32[](1);
        capabilities[0] = capability;

        vm.prank(OPERATOR);
        registry.register(AGENT_ID, METADATA, ENDPOINT, capabilities);
        vm.prank(OPERATOR);
        registry.setCapability(AGENT_ID, capability, false);
        vm.prank(OPERATOR);
        registry.setCapability(AGENT_ID, capability, true);

        assertEq(registry.capabilityCount(AGENT_ID), 1);
        assertTrue(registry.hasCapability(AGENT_ID, capability));
    }

    function test_AdminCanDeactivateButCannotTakeOperatorOwnership() public {
        bytes32[] memory capabilities = new bytes32[](0);
        vm.prank(OPERATOR);
        registry.register(AGENT_ID, METADATA, ENDPOINT, capabilities);

        vm.prank(ADMIN);
        registry.adminDeactivate(AGENT_ID);
        assertFalse(registry.getAgent(AGENT_ID).active);
        assertEq(registry.getAgent(AGENT_ID).operator, OPERATOR);
    }

    function test_RejectsDuplicateAndUnauthorizedWrites() public {
        bytes32[] memory capabilities = new bytes32[](0);
        vm.prank(OPERATOR);
        registry.register(AGENT_ID, METADATA, ENDPOINT, capabilities);

        vm.expectRevert(ProtocolErrors.InvalidValue.selector);
        vm.prank(OPERATOR);
        registry.register(AGENT_ID, METADATA, ENDPOINT, capabilities);

        vm.expectRevert(abi.encodeWithSelector(ProtocolErrors.Unauthorized.selector, address(this)));
        registry.updateProfile(AGENT_ID, METADATA, ENDPOINT);
    }
}
