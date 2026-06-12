// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";

import {EscrowVault} from "../contracts/core/EscrowVault.sol";
import {JobTypes} from "../contracts/libraries/JobTypes.sol";
import {ProtocolErrors} from "../contracts/libraries/ProtocolErrors.sol";
import {FeeOnTransferToken} from "../contracts/mocks/FeeOnTransferToken.sol";
import {MockERC20} from "../contracts/mocks/MockERC20.sol";

contract AdversarialTokensTest is Test {
    bytes32 internal constant JOB_ID = keccak256("job");
    address internal constant MANAGER = address(0x1000);
    address internal constant CLIENT = address(0x2000);
    address internal constant WORKER = address(0x3000);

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
        token.setFeesEnabled(false);
        token.mint(CLIENT, 2_100 ether);
        token.mint(WORKER, 25 ether);
        vm.prank(CLIENT);
        token.approve(address(vault), type(uint256).max);
        vm.prank(WORKER);
        token.approve(address(vault), type(uint256).max);

        vm.startPrank(MANAGER);
        vault.lockClientFunds(JOB_ID, CLIENT, address(token), 1_000 ether, 50 ether);
        vault.lockWorkerBond(JOB_ID, WORKER, address(token), 25 ether);
        vault.lockClientFunds(secondJobId, CLIENT, address(token), 1_000 ether, 50 ether);
        token.setFeesEnabled(true);
        token.setSenderPaysExtra(true);

        vm.expectRevert(
            abi.encodeWithSelector(
                ProtocolErrors.InvalidBalanceDelta.selector, 1_050 ether, 1_060.5 ether
            )
        );
        vault.refund(JOB_ID, CLIENT);
        vm.stopPrank();

        _assertFailedRefundRolledBack(token, 25 ether, 2_125 ether, 0, 0);
    }

    function test_RejectsInboundSenderPaysExtra() public {
        FeeOnTransferToken token = new FeeOnTransferToken();
        token.setSenderPaysExtra(true);
        token.mint(CLIENT, 1_100 ether);
        vm.prank(CLIENT);
        token.approve(address(vault), type(uint256).max);

        vm.expectRevert(
            abi.encodeWithSelector(
                ProtocolErrors.InvalidBalanceDelta.selector, 1_050 ether, 1_060.5 ether
            )
        );
        vm.prank(MANAGER);
        vault.lockClientFunds(JOB_ID, CLIENT, address(token), 1_000 ether, 50 ether);
    }

    function test_RejectsOutboundRecipientDeductedFee() public {
        FeeOnTransferToken token = new FeeOnTransferToken();
        token.setFeesEnabled(false);
        token.mint(CLIENT, 1_050 ether);
        vm.prank(CLIENT);
        token.approve(address(vault), type(uint256).max);
        vm.prank(MANAGER);
        vault.lockClientFunds(JOB_ID, CLIENT, address(token), 1_000 ether, 50 ether);
        token.setFeesEnabled(true);

        vm.expectRevert(
            abi.encodeWithSelector(
                ProtocolErrors.InvalidBalanceDelta.selector, 1_050 ether, 1_039.5 ether
            )
        );
        vm.prank(MANAGER);
        vault.refund(JOB_ID, CLIENT);

        _assertFailedRefundRolledBack(token, 0, 1_050 ether, 0, 0);
    }

    function _assertFailedRefundRolledBack(
        FeeOnTransferToken token,
        uint256 expectedWorkerBond,
        uint256 expectedVaultBalance,
        uint256 expectedClientBalance,
        uint256 expectedWorkerBalance
    ) internal view {
        JobTypes.LockedBalance memory locked = vault.balanceOfJob(JOB_ID);
        assertFalse(vault.isFinalized(JOB_ID));
        assertEq(locked.token, address(token));
        assertEq(locked.paymentAmount, 1_000 ether);
        assertEq(locked.clientBond, 50 ether);
        assertEq(locked.workerBond, expectedWorkerBond);
        assertEq(token.balanceOf(address(vault)), expectedVaultBalance);
        assertEq(token.balanceOf(CLIENT), expectedClientBalance);
        assertEq(token.balanceOf(WORKER), expectedWorkerBalance);
    }
}
