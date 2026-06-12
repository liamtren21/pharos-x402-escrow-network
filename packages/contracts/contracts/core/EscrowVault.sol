// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

import {JobTypes} from "../libraries/JobTypes.sol";
import {ProtocolErrors} from "../libraries/ProtocolErrors.sol";

contract EscrowVault is ReentrancyGuard {
    using SafeERC20 for IERC20;

    address public immutable manager;

    mapping(bytes32 jobId => JobTypes.LockedBalance balance) private lockedBalances;
    mapping(bytes32 jobId => address client) private clients;
    mapping(bytes32 jobId => address worker) private workers;
    mapping(bytes32 jobId => bool locked) private clientLocks;
    mapping(bytes32 jobId => bool locked) private workerLocks;
    mapping(bytes32 jobId => bool finalized) private finalizedJobs;
    mapping(address token => uint256 liability) public outstandingLiability;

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

    modifier onlyManager() {
        if (msg.sender != manager) {
            revert ProtocolErrors.Unauthorized(msg.sender);
        }
        _;
    }

    constructor(address manager_) {
        if (manager_ == address(0)) {
            revert ProtocolErrors.ZeroAddress();
        }
        manager = manager_;
    }

    function lockClientFunds(
        bytes32 jobId,
        address client,
        address token,
        uint256 payment,
        uint256 bond
    ) external onlyManager nonReentrant {
        if (jobId == bytes32(0) || payment == 0) {
            revert ProtocolErrors.InvalidValue();
        }
        if (client == address(0)) {
            revert ProtocolErrors.ZeroAddress();
        }
        _validateToken(token);
        if (finalizedJobs[jobId]) {
            revert ProtocolErrors.JobAlreadyFinalized(jobId);
        }
        if (clientLocks[jobId]) {
            revert ProtocolErrors.ClientFundsAlreadyLocked(jobId);
        }

        uint256 total = payment + bond;
        IERC20 escrowToken = IERC20(token);
        _ensureSolvent(escrowToken);
        _pullExact(escrowToken, client, total);

        lockedBalances[jobId] = JobTypes.LockedBalance({
            token: token,
            paymentAmount: payment,
            clientBond: bond,
            workerBond: 0
        });
        clients[jobId] = client;
        clientLocks[jobId] = true;
        outstandingLiability[token] += total;
        _ensureSolvent(escrowToken);

        emit ClientFundsLocked(jobId, client, token, payment, bond);
    }

    function lockWorkerBond(bytes32 jobId, address worker, address token, uint256 bond)
        external
        onlyManager
        nonReentrant
    {
        if (worker == address(0)) {
            revert ProtocolErrors.ZeroAddress();
        }
        _validateToken(token);
        if (!clientLocks[jobId]) {
            revert ProtocolErrors.UnknownJob(jobId);
        }
        if (finalizedJobs[jobId]) {
            revert ProtocolErrors.JobAlreadyFinalized(jobId);
        }
        if (workerLocks[jobId]) {
            revert ProtocolErrors.WorkerAlreadyLocked(jobId);
        }

        JobTypes.LockedBalance storage locked = lockedBalances[jobId];
        if (locked.token != token) {
            revert ProtocolErrors.TokenMismatch(locked.token, token);
        }

        IERC20 escrowToken = IERC20(token);
        _ensureSolvent(escrowToken);
        if (bond != 0) {
            _pullExact(escrowToken, worker, bond);
        }
        locked.workerBond = bond;
        workers[jobId] = worker;
        workerLocks[jobId] = true;
        outstandingLiability[token] += bond;
        _ensureSolvent(escrowToken);

        emit WorkerBondLocked(jobId, worker, token, bond);
    }

    function settle(bytes32 jobId, JobTypes.Settlement calldata settlement)
        external
        onlyManager
        nonReentrant
    {
        JobTypes.LockedBalance memory locked = _activeBalance(jobId);
        if (!workerLocks[jobId]) {
            revert ProtocolErrors.WorkerNotLocked(jobId);
        }
        _validateAllocation(jobId, locked, settlement);
        _validateRecipient(settlement.workerRecipient, settlement.workerPayment);
        _validateRecipient(settlement.clientRecipient, settlement.clientRefund);
        _validateRecipient(settlement.workerBondRecipient, settlement.workerBondRefund);
        _validateRecipient(settlement.treasury, settlement.treasuryFee);

        IERC20 token = IERC20(locked.token);
        _ensureSolvent(token);
        outstandingLiability[locked.token] -= _totalLocked(locked);
        finalizedJobs[jobId] = true;
        delete lockedBalances[jobId];

        _pushExact(token, settlement.workerRecipient, settlement.workerPayment);
        _pushExact(token, settlement.clientRecipient, settlement.clientRefund);
        _pushExact(token, settlement.workerBondRecipient, settlement.workerBondRefund);
        _pushExact(token, settlement.treasury, settlement.treasuryFee);
        _ensureSolvent(token);

        emit JobSettled(
            jobId,
            locked.token,
            settlement.workerRecipient,
            settlement.clientRecipient,
            settlement.workerBondRecipient,
            settlement.treasury,
            settlement.workerPayment,
            settlement.clientRefund,
            settlement.workerBondRefund,
            settlement.treasuryFee
        );
    }

    function refund(bytes32 jobId, address client) external onlyManager nonReentrant {
        JobTypes.LockedBalance memory locked = _activeBalance(jobId);
        address recordedClient = clients[jobId];
        if (client != recordedClient) {
            revert ProtocolErrors.WrongClient(recordedClient, client);
        }

        address worker = workers[jobId];
        uint256 clientAmount = locked.paymentAmount + locked.clientBond;
        IERC20 token = IERC20(locked.token);
        _ensureSolvent(token);
        outstandingLiability[locked.token] -= clientAmount + locked.workerBond;
        finalizedJobs[jobId] = true;
        delete lockedBalances[jobId];

        _pushExact(token, client, clientAmount);
        _pushExact(token, worker, locked.workerBond);
        _ensureSolvent(token);

        emit JobRefunded(jobId, client, locked.token, worker, clientAmount, locked.workerBond);
    }

    function balanceOfJob(bytes32 jobId) external view returns (JobTypes.LockedBalance memory) {
        return lockedBalances[jobId];
    }

    function isFinalized(bytes32 jobId) external view returns (bool) {
        return finalizedJobs[jobId];
    }

    function _activeBalance(bytes32 jobId) private view returns (JobTypes.LockedBalance memory) {
        if (!clientLocks[jobId]) {
            revert ProtocolErrors.UnknownJob(jobId);
        }
        if (finalizedJobs[jobId]) {
            revert ProtocolErrors.JobAlreadyFinalized(jobId);
        }
        return lockedBalances[jobId];
    }

    function _validateToken(address token) private view {
        if (token == address(0) || token.code.length == 0) {
            revert ProtocolErrors.InvalidToken(token);
        }
    }

    function _validateAllocation(
        bytes32 jobId,
        JobTypes.LockedBalance memory locked,
        JobTypes.Settlement calldata settlement
    ) private pure {
        uint256 remaining = locked.paymentAmount + locked.clientBond + locked.workerBond;
        remaining = _subtractAllocation(jobId, remaining, settlement.workerPayment);
        remaining = _subtractAllocation(jobId, remaining, settlement.clientRefund);
        remaining = _subtractAllocation(jobId, remaining, settlement.workerBondRefund);
        remaining = _subtractAllocation(jobId, remaining, settlement.treasuryFee);
        if (remaining != 0) {
            revert ProtocolErrors.InvalidAllocation(jobId);
        }
    }

    function _subtractAllocation(bytes32 jobId, uint256 remaining, uint256 amount)
        private
        pure
        returns (uint256)
    {
        if (amount > remaining) {
            revert ProtocolErrors.InvalidAllocation(jobId);
        }
        return remaining - amount;
    }

    function _validateRecipient(address recipient, uint256 amount) private pure {
        if (amount != 0 && recipient == address(0)) {
            revert ProtocolErrors.ZeroAddress();
        }
    }

    function _totalLocked(JobTypes.LockedBalance memory locked) private pure returns (uint256) {
        return locked.paymentAmount + locked.clientBond + locked.workerBond;
    }

    function _ensureSolvent(IERC20 token) private view {
        uint256 balance = token.balanceOf(address(this));
        uint256 liability = outstandingLiability[address(token)];
        if (balance < liability) {
            revert ProtocolErrors.InsufficientTokenBalance(address(token), balance, liability);
        }
    }

    function _pullExact(IERC20 token, address from, uint256 amount) private {
        uint256 vaultBalanceBefore = token.balanceOf(address(this));
        uint256 senderBalanceBefore = token.balanceOf(from);
        token.safeTransferFrom(from, address(this), amount);
        uint256 vaultBalanceAfter = token.balanceOf(address(this));
        uint256 senderBalanceAfter = token.balanceOf(from);
        uint256 received =
            vaultBalanceAfter >= vaultBalanceBefore ? vaultBalanceAfter - vaultBalanceBefore : 0;
        if (received != amount) {
            revert ProtocolErrors.InvalidBalanceDelta(amount, received);
        }
        uint256 sent =
            senderBalanceBefore >= senderBalanceAfter ? senderBalanceBefore - senderBalanceAfter : 0;
        if (sent != amount) {
            revert ProtocolErrors.InvalidBalanceDelta(amount, sent);
        }
    }

    function _pushExact(IERC20 token, address recipient, uint256 amount) private {
        if (amount == 0) {
            return;
        }
        if (recipient == address(this)) {
            revert ProtocolErrors.InvalidRecipient(recipient);
        }
        uint256 vaultBalanceBefore = token.balanceOf(address(this));
        uint256 recipientBalanceBefore = token.balanceOf(recipient);
        token.safeTransfer(recipient, amount);
        uint256 vaultBalanceAfter = token.balanceOf(address(this));
        uint256 recipientBalanceAfter = token.balanceOf(recipient);
        uint256 sent =
            vaultBalanceBefore >= vaultBalanceAfter ? vaultBalanceBefore - vaultBalanceAfter : 0;
        if (sent != amount) {
            revert ProtocolErrors.InvalidBalanceDelta(amount, sent);
        }
        uint256 received = recipientBalanceAfter >= recipientBalanceBefore
            ? recipientBalanceAfter - recipientBalanceBefore
            : 0;
        if (received != amount) {
            revert ProtocolErrors.InvalidBalanceDelta(amount, received);
        }
    }
}
