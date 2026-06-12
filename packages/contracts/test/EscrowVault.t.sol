// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";

import {EscrowVault} from "../contracts/core/EscrowVault.sol";
import {JobTypes} from "../contracts/libraries/JobTypes.sol";
import {ProtocolErrors} from "../contracts/libraries/ProtocolErrors.sol";
import {MockERC20} from "../contracts/mocks/MockERC20.sol";

contract EscrowVaultTest is Test {
    event ClientFundsLocked(
        bytes32 indexed jobId,
        address indexed client,
        address indexed token,
        uint256 payment,
        uint256 bond
    );
    event WorkerBondLocked(
        bytes32 indexed jobId, address indexed worker, address indexed token, uint256 bond
    );
    event JobSettled(
        bytes32 indexed jobId,
        address indexed token,
        address indexed workerRecipient,
        address clientRecipient,
        address workerBondRecipient,
        address treasury,
        uint256 workerPayment,
        uint256 clientRefund,
        uint256 workerBondRefund,
        uint256 treasuryFee
    );
    event JobRefunded(
        bytes32 indexed jobId,
        address indexed client,
        address indexed token,
        address worker,
        uint256 clientAmount,
        uint256 workerAmount
    );

    bytes32 internal constant JOB_ID = keccak256("job");
    address internal constant MANAGER = address(0x1000);
    address internal constant CLIENT = address(0x2000);
    address internal constant WORKER = address(0x3000);
    address internal constant TREASURY = address(0x4000);
    address internal constant OTHER = address(0x5000);

    uint256 internal constant PAYMENT = 1_000 ether;
    uint256 internal constant CLIENT_BOND = 50 ether;
    uint256 internal constant WORKER_BOND = 25 ether;

    EscrowVault internal vault;
    MockERC20 internal token;

    function setUp() public {
        vault = new EscrowVault(MANAGER);
        token = new MockERC20();
        token.mint(CLIENT, PAYMENT + CLIENT_BOND);
        token.mint(WORKER, WORKER_BOND);
        vm.prank(CLIENT);
        token.approve(address(vault), type(uint256).max);
        vm.prank(WORKER);
        token.approve(address(vault), type(uint256).max);
    }

    function test_LocksPaymentAndClientBondUsingBalanceDelta() public {
        vm.expectEmit(true, true, true, true);
        emit ClientFundsLocked(JOB_ID, CLIENT, address(token), PAYMENT, CLIENT_BOND);
        _lockClient(JOB_ID, CLIENT, address(token), PAYMENT, CLIENT_BOND);

        JobTypes.LockedBalance memory locked = vault.balanceOfJob(JOB_ID);
        assertEq(locked.token, address(token));
        assertEq(locked.paymentAmount, PAYMENT);
        assertEq(locked.clientBond, CLIENT_BOND);
        assertEq(locked.workerBond, 0);
        assertEq(token.balanceOf(address(vault)), PAYMENT + CLIENT_BOND);
        assertEq(token.balanceOf(CLIENT), 0);
    }

    function test_LocksWorkerBondBeforeWorkStarts() public {
        _lockClient(JOB_ID, CLIENT, address(token), PAYMENT, CLIENT_BOND);
        vm.expectEmit(true, true, true, true);
        emit WorkerBondLocked(JOB_ID, WORKER, address(token), WORKER_BOND);
        _lockWorker(JOB_ID, WORKER, address(token), WORKER_BOND);

        JobTypes.LockedBalance memory locked = vault.balanceOfJob(JOB_ID);
        assertEq(locked.workerBond, WORKER_BOND);
        assertEq(token.balanceOf(address(vault)), PAYMENT + CLIENT_BOND + WORKER_BOND);
    }

    function test_OnlyManagerCanReleaseOrRefund() public {
        _lockBoth();

        vm.expectRevert(abi.encodeWithSelector(ProtocolErrors.Unauthorized.selector, address(this)));
        vault.settle(JOB_ID, _settlement());

        vm.expectRevert(abi.encodeWithSelector(ProtocolErrors.Unauthorized.selector, address(this)));
        vault.refund(JOB_ID, CLIENT);
    }

    function test_OnlyManagerCanLockClientFunds() public {
        vm.expectRevert(abi.encodeWithSelector(ProtocolErrors.Unauthorized.selector, address(this)));
        vault.lockClientFunds(JOB_ID, CLIENT, address(token), PAYMENT, CLIENT_BOND);
    }

    function test_OnlyManagerCanLockWorkerBond() public {
        _lockClient(JOB_ID, CLIENT, address(token), PAYMENT, CLIENT_BOND);

        vm.expectRevert(abi.encodeWithSelector(ProtocolErrors.Unauthorized.selector, address(this)));
        vault.lockWorkerBond(JOB_ID, WORKER, address(token), WORKER_BOND);
    }

    function test_CannotReleaseMoreThanLocked() public {
        _lockBoth();
        JobTypes.Settlement memory settlement = _settlement();
        settlement.workerPayment += 1;

        vm.expectRevert(abi.encodeWithSelector(ProtocolErrors.InvalidAllocation.selector, JOB_ID));
        vm.prank(MANAGER);
        vault.settle(JOB_ID, settlement);
    }

    function test_SettlesExactAllocationAndReconcilesBalances() public {
        _lockBoth();
        JobTypes.Settlement memory settlement = _settlement();

        vm.expectEmit(true, true, true, true);
        emit JobSettled(
            JOB_ID,
            address(token),
            WORKER,
            CLIENT,
            WORKER,
            TREASURY,
            settlement.workerPayment,
            settlement.clientRefund,
            settlement.workerBondRefund,
            settlement.treasuryFee
        );
        vm.prank(MANAGER);
        vault.settle(JOB_ID, settlement);

        assertEq(token.balanceOf(WORKER), settlement.workerPayment + settlement.workerBondRefund);
        assertEq(token.balanceOf(CLIENT), settlement.clientRefund);
        assertEq(token.balanceOf(TREASURY), settlement.treasuryFee);
        assertEq(token.balanceOf(address(vault)), 0);
        _assertZeroBalance(vault.balanceOfJob(JOB_ID));
        assertTrue(vault.isFinalized(JOB_ID));
    }

    function test_RefundsBeforeWorkerLock() public {
        _lockClient(JOB_ID, CLIENT, address(token), PAYMENT, CLIENT_BOND);

        vm.prank(MANAGER);
        vault.refund(JOB_ID, CLIENT);

        assertEq(token.balanceOf(CLIENT), PAYMENT + CLIENT_BOND);
        assertEq(token.balanceOf(address(vault)), 0);
        assertTrue(vault.isFinalized(JOB_ID));
    }

    function test_RefundsAfterWorkerLock() public {
        _lockBoth();

        vm.expectEmit(true, true, true, true);
        emit JobRefunded(
            JOB_ID, CLIENT, address(token), WORKER, PAYMENT + CLIENT_BOND, WORKER_BOND
        );
        vm.prank(MANAGER);
        vault.refund(JOB_ID, CLIENT);

        assertEq(token.balanceOf(CLIENT), PAYMENT + CLIENT_BOND);
        assertEq(token.balanceOf(WORKER), WORKER_BOND);
        assertEq(token.balanceOf(address(vault)), 0);
        assertTrue(vault.isFinalized(JOB_ID));
    }

    function test_AllowsZeroWorkerBondButRecordsWorkerLock() public {
        _lockClient(JOB_ID, CLIENT, address(token), PAYMENT, CLIENT_BOND);
        _lockWorker(JOB_ID, WORKER, address(token), 0);

        vm.expectRevert(abi.encodeWithSelector(ProtocolErrors.WorkerAlreadyLocked.selector, JOB_ID));
        _lockWorker(JOB_ID, OTHER, address(token), 0);

        JobTypes.Settlement memory settlement = JobTypes.Settlement({
            workerRecipient: WORKER,
            workerPayment: PAYMENT,
            clientRecipient: CLIENT,
            clientRefund: CLIENT_BOND,
            workerBondRecipient: address(0),
            workerBondRefund: 0,
            treasury: address(0),
            treasuryFee: 0
        });
        vm.prank(MANAGER);
        vault.settle(JOB_ID, settlement);
        assertTrue(vault.isFinalized(JOB_ID));
    }

    function test_AllowsZeroClientBond() public {
        _lockClient(JOB_ID, CLIENT, address(token), PAYMENT, 0);
        _lockWorker(JOB_ID, WORKER, address(token), WORKER_BOND);

        vm.prank(MANAGER);
        vault.refund(JOB_ID, CLIENT);

        assertEq(token.balanceOf(CLIENT), PAYMENT + CLIENT_BOND);
        assertEq(token.balanceOf(WORKER), WORKER_BOND);
    }

    function test_RejectsDuplicateLocksAndMismatchedToken() public {
        _lockClient(JOB_ID, CLIENT, address(token), PAYMENT, CLIENT_BOND);

        vm.expectRevert(abi.encodeWithSelector(ProtocolErrors.ClientFundsAlreadyLocked.selector, JOB_ID));
        _lockClient(JOB_ID, CLIENT, address(token), PAYMENT, CLIENT_BOND);

        MockERC20 otherToken = new MockERC20();
        vm.expectRevert(
            abi.encodeWithSelector(
                ProtocolErrors.TokenMismatch.selector, address(token), address(otherToken)
            )
        );
        _lockWorker(JOB_ID, WORKER, address(otherToken), 0);

        _lockWorker(JOB_ID, WORKER, address(token), 0);
        vm.expectRevert(abi.encodeWithSelector(ProtocolErrors.WorkerAlreadyLocked.selector, JOB_ID));
        _lockWorker(JOB_ID, OTHER, address(token), 0);
    }

    function test_RejectsUnfundedWorkerLockAndUnknownFinalization() public {
        vm.expectRevert(abi.encodeWithSelector(ProtocolErrors.UnknownJob.selector, JOB_ID));
        _lockWorker(JOB_ID, WORKER, address(token), WORKER_BOND);

        vm.expectRevert(abi.encodeWithSelector(ProtocolErrors.UnknownJob.selector, JOB_ID));
        vm.prank(MANAGER);
        vault.refund(JOB_ID, CLIENT);
    }

    function test_RejectsWrongClientAndSecondFinalization() public {
        _lockBoth();

        vm.expectRevert(abi.encodeWithSelector(ProtocolErrors.WrongClient.selector, CLIENT, OTHER));
        vm.prank(MANAGER);
        vault.refund(JOB_ID, OTHER);

        vm.prank(MANAGER);
        vault.refund(JOB_ID, CLIENT);

        vm.expectRevert(abi.encodeWithSelector(ProtocolErrors.JobAlreadyFinalized.selector, JOB_ID));
        vm.prank(MANAGER);
        vault.refund(JOB_ID, CLIENT);

        vm.expectRevert(abi.encodeWithSelector(ProtocolErrors.JobAlreadyFinalized.selector, JOB_ID));
        vm.prank(MANAGER);
        vault.settle(JOB_ID, _settlement());
    }

    function test_RejectsInvalidRecipientAndUnderAllocation() public {
        _lockBoth();
        JobTypes.Settlement memory settlement = _settlement();
        settlement.workerRecipient = address(0);

        vm.expectRevert(ProtocolErrors.ZeroAddress.selector);
        vm.prank(MANAGER);
        vault.settle(JOB_ID, settlement);

        settlement = _settlement();
        settlement.clientRefund -= 1;
        vm.expectRevert(abi.encodeWithSelector(ProtocolErrors.InvalidAllocation.selector, JOB_ID));
        vm.prank(MANAGER);
        vault.settle(JOB_ID, settlement);
    }

    function test_RejectsVaultAsNonzeroSettlementRecipient() public {
        _lockBoth();
        JobTypes.Settlement memory settlement = _settlement();
        settlement.workerRecipient = address(vault);

        vm.expectRevert(
            abi.encodeWithSelector(ProtocolErrors.InvalidRecipient.selector, address(vault))
        );
        vm.prank(MANAGER);
        vault.settle(JOB_ID, settlement);
    }

    function test_SettlementRequiresBothLocks() public {
        _lockClient(JOB_ID, CLIENT, address(token), PAYMENT, CLIENT_BOND);

        vm.expectRevert(abi.encodeWithSelector(ProtocolErrors.WorkerNotLocked.selector, JOB_ID));
        vm.prank(MANAGER);
        vault.settle(JOB_ID, _settlement());
    }

    function test_RejectsZeroManagerJobIdClientAndPayment() public {
        vm.expectRevert(ProtocolErrors.ZeroAddress.selector);
        new EscrowVault(address(0));

        vm.expectRevert(ProtocolErrors.InvalidValue.selector);
        _lockClient(bytes32(0), CLIENT, address(token), PAYMENT, CLIENT_BOND);

        vm.expectRevert(ProtocolErrors.ZeroAddress.selector);
        _lockClient(JOB_ID, address(0), address(token), PAYMENT, CLIENT_BOND);

        vm.expectRevert(ProtocolErrors.InvalidValue.selector);
        _lockClient(JOB_ID, CLIENT, address(token), 0, CLIENT_BOND);
    }

    function test_RejectsZeroWorker() public {
        _lockClient(JOB_ID, CLIENT, address(token), PAYMENT, CLIENT_BOND);
        vm.expectRevert(ProtocolErrors.ZeroAddress.selector);
        _lockWorker(JOB_ID, address(0), address(token), 0);
    }

    function _lockBoth() internal {
        _lockClient(JOB_ID, CLIENT, address(token), PAYMENT, CLIENT_BOND);
        _lockWorker(JOB_ID, WORKER, address(token), WORKER_BOND);
    }

    function _lockClient(
        bytes32 jobId,
        address client,
        address tokenAddress,
        uint256 payment,
        uint256 bond
    ) internal {
        vm.prank(MANAGER);
        vault.lockClientFunds(jobId, client, tokenAddress, payment, bond);
    }

    function _lockWorker(bytes32 jobId, address worker, address tokenAddress, uint256 bond) internal {
        vm.prank(MANAGER);
        vault.lockWorkerBond(jobId, worker, tokenAddress, bond);
    }

    function _settlement() internal pure returns (JobTypes.Settlement memory) {
        return JobTypes.Settlement({
            workerRecipient: WORKER,
            workerPayment: 900 ether,
            clientRecipient: CLIENT,
            clientRefund: 50 ether,
            workerBondRecipient: WORKER,
            workerBondRefund: 25 ether,
            treasury: TREASURY,
            treasuryFee: 100 ether
        });
    }

    function _assertZeroBalance(JobTypes.LockedBalance memory locked) internal pure {
        assertEq(locked.token, address(0));
        assertEq(locked.paymentAmount, 0);
        assertEq(locked.clientBond, 0);
        assertEq(locked.workerBond, 0);
    }
}
