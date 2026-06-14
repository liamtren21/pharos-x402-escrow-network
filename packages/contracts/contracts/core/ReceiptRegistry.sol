// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {JobTypes} from "../libraries/JobTypes.sol";
import {ProtocolErrors} from "../libraries/ProtocolErrors.sol";

contract ReceiptRegistry {
    address public immutable manager;

    mapping(bytes32 jobId => JobTypes.SettlementReceipt receipt) private receipts;
    mapping(bytes32 jobId => bool exists) private existingReceipts;

    event ReceiptRecorded(bytes32 indexed jobId, bytes32 indexed receiptHash);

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

    function recordReceipt(bytes32 jobId, JobTypes.SettlementReceipt calldata receipt)
        external
        onlyManager
    {
        if (existingReceipts[jobId]) {
            revert ProtocolErrors.DuplicateReceipt(jobId);
        }
        if (
            jobId == bytes32(0) || receipt.jobId != jobId || receipt.timestamp == 0
                || (
                    receipt.terminalState != JobTypes.JobState.Settled
                        && receipt.terminalState != JobTypes.JobState.Refunded
                        && receipt.terminalState != JobTypes.JobState.Cancelled
                )
                || !_validDisputeCommitments(receipt)
        ) {
            revert ProtocolErrors.InvalidValue();
        }
        receipts[jobId] = receipt;
        existingReceipts[jobId] = true;
        emit ReceiptRecorded(jobId, keccak256(abi.encode(receipt)));
    }

    function getReceipt(bytes32 jobId) external view returns (JobTypes.SettlementReceipt memory) {
        if (!existingReceipts[jobId]) {
            revert ProtocolErrors.UnknownReceipt(jobId);
        }
        return receipts[jobId];
    }

    function receiptHash(bytes32 jobId) external view returns (bytes32) {
        if (!existingReceipts[jobId]) {
            revert ProtocolErrors.UnknownReceipt(jobId);
        }
        return keccak256(abi.encode(receipts[jobId]));
    }

    function _validDisputeCommitments(JobTypes.SettlementReceipt calldata receipt)
        private
        pure
        returns (bool)
    {
        bool hasClaim = receipt.disputeClaimHash != bytes32(0);
        bool hasEvidence = receipt.disputeEvidenceHash != bytes32(0);
        if (hasClaim != hasEvidence) {
            return false;
        }
        if (receipt.rulingHash != bytes32(0)) {
            return hasClaim && receipt.settlementHash != bytes32(0)
                && receipt.terminalState == JobTypes.JobState.Settled;
        }
        if (hasClaim) {
            return receipt.settlementHash != bytes32(0) && receipt.treasuryFee == 0
                && receipt.terminalState == JobTypes.JobState.Refunded;
        }
        return true;
    }
}
