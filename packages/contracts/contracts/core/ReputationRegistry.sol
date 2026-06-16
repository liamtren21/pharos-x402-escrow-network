// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

import {IReceiptRegistry} from "../interfaces/IReceiptRegistry.sol";
import {JobTypes} from "../libraries/JobTypes.sol";
import {ProtocolErrors} from "../libraries/ProtocolErrors.sol";

contract ReputationRegistry is Ownable2Step {
    struct Reputation {
        uint64 completedJobs;
        uint64 verifiedJobs;
        uint64 disputedJobs;
        uint256 totalValueSettled;
        uint256 cumulativeResponseSeconds;
    }

    IReceiptRegistry public immutable receipts;
    address public recorder;
    mapping(address agent => Reputation reputation) private reputations;
    mapping(bytes32 receiptHash => bool processed) public processedReceipt;

    event RecorderChanged(address indexed previousRecorder, address indexed nextRecorder);
    event ReputationContributionRecorded(
        bytes32 indexed jobId,
        bytes32 indexed receiptHash,
        address indexed agent,
        bool verified,
        bool disputed,
        uint256 valueSettled,
        uint64 responseSeconds
    );

    constructor(address initialOwner, address initialRecorder, address receiptRegistry)
        Ownable(initialOwner)
    {
        if (initialRecorder == address(0) || receiptRegistry == address(0)) {
            revert ProtocolErrors.ZeroAddress();
        }
        recorder = initialRecorder;
        receipts = IReceiptRegistry(receiptRegistry);
    }

    function setRecorder(address nextRecorder) external onlyOwner {
        if (nextRecorder == address(0)) {
            revert ProtocolErrors.ZeroAddress();
        }
        address previous = recorder;
        recorder = nextRecorder;
        emit RecorderChanged(previous, nextRecorder);
    }

    function recordContribution(
        bytes32 jobId,
        address agent,
        bool verified,
        bool disputed,
        uint64 responseSeconds
    ) external {
        if (msg.sender != recorder) {
            revert ProtocolErrors.Unauthorized(msg.sender);
        }
        if (agent == address(0)) {
            revert ProtocolErrors.ZeroAddress();
        }

        bytes32 receiptHash;
        JobTypes.SettlementReceipt memory receipt;
        try receipts.receiptHash(jobId) returns (bytes32 value) {
            receiptHash = value;
            receipt = receipts.getReceipt(jobId);
        } catch {
            revert ProtocolErrors.UnknownReceipt(jobId);
        }
        if (processedReceipt[receiptHash]) {
            revert ProtocolErrors.DuplicateReceipt(jobId);
        }
        if (
            receipt.terminalState != JobTypes.JobState.Settled
                && receipt.terminalState != JobTypes.JobState.Refunded
                && receipt.terminalState != JobTypes.JobState.Cancelled
        ) {
            revert ProtocolErrors.InvalidValue();
        }

        processedReceipt[receiptHash] = true;
        Reputation storage score = reputations[agent];
        score.completedJobs++;
        if (verified) score.verifiedJobs++;
        if (disputed) score.disputedJobs++;
        if (receipt.terminalState == JobTypes.JobState.Settled) {
            score.totalValueSettled += receipt.paymentAmount;
        }
        score.cumulativeResponseSeconds += responseSeconds;

        emit ReputationContributionRecorded(
            jobId,
            receiptHash,
            agent,
            verified,
            disputed,
            receipt.terminalState == JobTypes.JobState.Settled ? receipt.paymentAmount : 0,
            responseSeconds
        );
    }

    function getReputation(address agent) external view returns (Reputation memory) {
        return reputations[agent];
    }
}
