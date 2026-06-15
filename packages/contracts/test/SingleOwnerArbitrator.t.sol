// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";

import {ProtocolErrors} from "../contracts/libraries/ProtocolErrors.sol";
import {SingleOwnerArbitrator} from "../contracts/modules/SingleOwnerArbitrator.sol";

contract ArbitratorTarget {
    uint256 public received;

    function setValue(uint256 value) external payable returns (uint256) {
        received = msg.value;
        return value + 1;
    }

    function fail() external pure {
        revert("target failure");
    }
}

contract SingleOwnerArbitratorTest is Test {
    address internal constant OWNER = address(0xA11CE);
    address internal constant OUTSIDER = address(0xB0B);

    SingleOwnerArbitrator internal arbitrator;
    ArbitratorTarget internal target;

    function setUp() public {
        arbitrator = new SingleOwnerArbitrator(OWNER);
        target = new ArbitratorTarget();
        vm.deal(OWNER, 1 ether);
    }

    function test_ConstructorRejectsZeroOwner() public {
        vm.expectRevert(ProtocolErrors.ZeroAddress.selector);
        new SingleOwnerArbitrator(address(0));
    }

    function test_OnlyOwnerCanExecute() public {
        vm.prank(OUTSIDER);
        vm.expectRevert(abi.encodeWithSelector(ProtocolErrors.Unauthorized.selector, OUTSIDER));
        arbitrator.execute(address(target), abi.encodeCall(target.setValue, (7)));
    }

    function test_RejectsZeroTarget() public {
        vm.prank(OWNER);
        vm.expectRevert(ProtocolErrors.ZeroAddress.selector);
        arbitrator.execute(address(0), "");
    }

    function test_OwnerForwardsCallValueAndReturnData() public {
        vm.prank(OWNER);
        bytes memory result =
            arbitrator.execute{value: 0.25 ether}(address(target), abi.encodeCall(target.setValue, (7)));

        assertEq(abi.decode(result, (uint256)), 8);
        assertEq(target.received(), 0.25 ether);
    }

    function test_ExecuteBubblesTargetRevert() public {
        vm.prank(OWNER);
        vm.expectRevert("target failure");
        arbitrator.execute(address(target), abi.encodeCall(target.fail, ()));
    }
}
