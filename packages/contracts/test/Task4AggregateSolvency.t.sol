// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";

import {EscrowVault} from "../contracts/core/EscrowVault.sol";
import {JobTypes} from "../contracts/libraries/JobTypes.sol";
import {ProtocolErrors} from "../contracts/libraries/ProtocolErrors.sol";
import {RebasingToken} from "../contracts/mocks/RebasingToken.sol";

contract Task4AggregateSolvencyTest is Test {
    bytes32 internal constant JOB_ONE = keccak256("job-one");
    bytes32 internal constant JOB_TWO = keccak256("job-two");
    address internal constant MANAGER = address(0x1000);
    address internal constant CLIENT = address(0x2000);
    address internal constant WORKER = address(0x3000);
    address internal constant TREASURY = address(0x4000);

    uint256 internal constant PAYMENT = 1_000 ether;
    uint256 internal constant CLIENT_BOND = 50 ether;
    uint256 internal constant WORKER_BOND = 25 ether;
    uint256 internal constant JOB_LIABILITY = PAYMENT + CLIENT_BOND + WORKER_BOND;

    EscrowVault internal vault;
    RebasingToken internal token;

    function setUp() public {
        vault = new EscrowVault(MANAGER);
        token = new RebasingToken();
        token.mint(CLIENT, 2 * (PAYMENT + CLIENT_BOND));
        token.mint(WORKER, 2 * WORKER_BOND);
        vm.prank(CLIENT);
        token.approve(address(vault), type(uint256).max);
        vm.prank(WORKER);
        token.approve(address(vault), type(uint256).max);
    }

    function test_AggregateLiabilityChangesAsFundsLockAndJobsFinalize() public {
        _lockClient(JOB_ONE);
        assertEq(vault.outstandingLiability(address(token)), PAYMENT + CLIENT_BOND);

        _lockWorker(JOB_ONE);
        assertEq(vault.outstandingLiability(address(token)), JOB_LIABILITY);

        _lockBoth(JOB_TWO);
        assertEq(vault.outstandingLiability(address(token)), 2 * JOB_LIABILITY);

        _settle(JOB_ONE);
        assertEq(vault.outstandingLiability(address(token)), JOB_LIABILITY);

        vm.prank(MANAGER);
        vault.refund(JOB_TWO, CLIENT);
        assertEq(vault.outstandingLiability(address(token)), 0);
    }

    function test_TwoSharedTokenJobsCannotFinalizeAfterNegativeRebase() public {
        _lockBoth(JOB_ONE);
        _lockBoth(JOB_TWO);
        token.negativeRebase(address(vault), 1);

        vm.expectRevert(
            abi.encodeWithSelector(
                ProtocolErrors.InsufficientTokenBalance.selector,
                address(token),
                2 * JOB_LIABILITY - 1,
                2 * JOB_LIABILITY
            )
        );
        _settle(JOB_ONE);

        assertEq(vault.outstandingLiability(address(token)), 2 * JOB_LIABILITY);
        assertFalse(vault.isFinalized(JOB_ONE));
        assertFalse(vault.isFinalized(JOB_TWO));
    }

    function test_CannotLockMoreFundsAfterNegativeRebase() public {
        _lockBoth(JOB_ONE);
        token.negativeRebase(address(vault), 1);
        uint256 clientBalanceBefore = token.balanceOf(CLIENT);

        vm.expectRevert(
            abi.encodeWithSelector(
                ProtocolErrors.InsufficientTokenBalance.selector,
                address(token),
                JOB_LIABILITY - 1,
                JOB_LIABILITY
            )
        );
        _lockClient(JOB_TWO);

        assertEq(vault.outstandingLiability(address(token)), JOB_LIABILITY);
        assertEq(token.balanceOf(CLIENT), clientBalanceBefore);
        assertEq(token.balanceOf(address(vault)), JOB_LIABILITY - 1);
    }

    function test_FinalizingOneSharedTokenJobLeavesOtherFullyBacked() public {
        _lockBoth(JOB_ONE);
        _lockBoth(JOB_TWO);

        _settle(JOB_ONE);

        assertEq(vault.outstandingLiability(address(token)), JOB_LIABILITY);
        assertEq(token.balanceOf(address(vault)), JOB_LIABILITY);
        assertTrue(vault.isFinalized(JOB_ONE));
        assertFalse(vault.isFinalized(JOB_TWO));
    }

    function test_FailedLaterOutboundTransferRollsBackLiabilityFinalizationAndBalances() public {
        _lockBoth(JOB_ONE);
        token.setSenderPaysExtraRecipient(CLIENT);
        uint256 vaultBalanceBefore = token.balanceOf(address(vault));
        uint256 workerBalanceBefore = token.balanceOf(WORKER);
        uint256 clientBalanceBefore = token.balanceOf(CLIENT);
        uint256 treasuryBalanceBefore = token.balanceOf(TREASURY);

        vm.expectRevert(
            abi.encodeWithSelector(
                ProtocolErrors.InvalidBalanceDelta.selector, CLIENT_BOND, CLIENT_BOND + 1
            )
        );
        _settle(JOB_ONE);

        assertEq(vault.outstandingLiability(address(token)), JOB_LIABILITY);
        assertFalse(vault.isFinalized(JOB_ONE));
        assertEq(token.balanceOf(address(vault)), vaultBalanceBefore);
        assertEq(token.balanceOf(WORKER), workerBalanceBefore);
        assertEq(token.balanceOf(CLIENT), clientBalanceBefore);
        assertEq(token.balanceOf(TREASURY), treasuryBalanceBefore);
    }

    function _lockBoth(bytes32 jobId) internal {
        _lockClient(jobId);
        _lockWorker(jobId);
    }

    function _lockClient(bytes32 jobId) internal {
        vm.prank(MANAGER);
        vault.lockClientFunds(jobId, CLIENT, address(token), PAYMENT, CLIENT_BOND);
    }

    function _lockWorker(bytes32 jobId) internal {
        vm.prank(MANAGER);
        vault.lockWorkerBond(jobId, WORKER, address(token), WORKER_BOND);
    }

    function _settle(bytes32 jobId) internal {
        JobTypes.Settlement memory settlement = JobTypes.Settlement({
            workerRecipient: WORKER,
            workerPayment: 900 ether,
            clientRecipient: CLIENT,
            clientRefund: CLIENT_BOND,
            workerBondRecipient: WORKER,
            workerBondRefund: WORKER_BOND,
            treasury: TREASURY,
            treasuryFee: 100 ether
        });
        vm.prank(MANAGER);
        vault.settle(jobId, settlement);
    }
}
