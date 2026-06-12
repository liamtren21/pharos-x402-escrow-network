// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";

import {EscrowVault} from "../contracts/core/EscrowVault.sol";
import {ProtocolErrors} from "../contracts/libraries/ProtocolErrors.sol";
import {FeeOnTransferToken} from "../contracts/mocks/FeeOnTransferToken.sol";
import {MockERC20} from "../contracts/mocks/MockERC20.sol";

contract AdversarialTokensTest is Test {
    bytes32 internal constant JOB_ID = keccak256("job");
    address internal constant MANAGER = address(0x1000);
    address internal constant CLIENT = address(0x2000);

    EscrowVault internal vault;

    function setUp() public {
        vault = new EscrowVault(MANAGER);
    }

    function test_RejectsFeeOnTransferToken() public {
        FeeOnTransferToken token = new FeeOnTransferToken();
        token.mint(CLIENT, 1_050 ether);
        vm.prank(CLIENT);
        token.approve(address(vault), type(uint256).max);

        vm.expectRevert(
            abi.encodeWithSelector(
                ProtocolErrors.InvalidBalanceDelta.selector, 1_050 ether, 1_039.5 ether
            )
        );
        vm.prank(MANAGER);
        vault.lockClientFunds(JOB_ID, CLIENT, address(token), 1_000 ether, 50 ether);
    }

    function test_RejectsZeroAndNoCodeToken() public {
        vm.expectRevert(abi.encodeWithSelector(ProtocolErrors.InvalidToken.selector, address(0)));
        vm.prank(MANAGER);
        vault.lockClientFunds(JOB_ID, CLIENT, address(0), 1 ether, 0);

        address noCode = address(0xBEEF);
        vm.expectRevert(abi.encodeWithSelector(ProtocolErrors.InvalidToken.selector, noCode));
        vm.prank(MANAGER);
        vault.lockClientFunds(JOB_ID, CLIENT, noCode, 1 ether, 0);
    }

    function test_RejectsWorkerTokenWithNoCode() public {
        MockERC20 token = new MockERC20();
        token.mint(CLIENT, 1 ether);
        vm.prank(CLIENT);
        token.approve(address(vault), 1 ether);
        vm.prank(MANAGER);
        vault.lockClientFunds(JOB_ID, CLIENT, address(token), 1 ether, 0);

        address noCode = address(0xBEEF);
        vm.expectRevert(abi.encodeWithSelector(ProtocolErrors.InvalidToken.selector, noCode));
        vm.prank(MANAGER);
        vault.lockWorkerBond(JOB_ID, address(0x3000), noCode, 0);
    }

    function test_RejectsOutboundBalanceDecreaseGreaterThanRequested() public {
        bytes32 secondJobId = keccak256("second-job");
        FeeOnTransferToken token = new FeeOnTransferToken();
        token.setSenderPaysExtra(true);
        token.mint(CLIENT, 2_200 ether);
        vm.prank(CLIENT);
        token.approve(address(vault), type(uint256).max);

        vm.startPrank(MANAGER);
        vault.lockClientFunds(JOB_ID, CLIENT, address(token), 1_000 ether, 50 ether);
        vault.lockClientFunds(secondJobId, CLIENT, address(token), 1_000 ether, 50 ether);

        vm.expectRevert(
            abi.encodeWithSelector(
                ProtocolErrors.InvalidBalanceDelta.selector, 1_050 ether, 1_060.5 ether
            )
        );
        vault.refund(JOB_ID, CLIENT);
        vm.stopPrank();

        assertFalse(vault.isFinalized(JOB_ID));
    }
}
