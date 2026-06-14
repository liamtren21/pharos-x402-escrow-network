// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IDisputeModule} from "../interfaces/IDisputeModule.sol";
import {JobTypes} from "../libraries/JobTypes.sol";
import {ProtocolErrors} from "../libraries/ProtocolErrors.sol";

contract MultisigDispute is IDisputeModule {
    bytes32 public constant MODULE_TYPE = keccak256("PHAROS_DISPUTE_DESIGNATED");
    uint32 public constant MODULE_VERSION = 1;
    uint16 public constant BPS_DENOMINATOR = 10_000;
    address public immutable arbitrator;
    mapping(bytes32 => JobTypes.DisputeRuling) private rulings;
    mapping(bytes32 => bool) private rulingExists;

    event RulingSubmitted(
        bytes32 indexed jobId,
        bytes32 indexed rulingHash,
        uint16 clientAwardBps,
        uint16 workerAwardBps,
        uint16 clientBondSlashBps,
        uint16 workerBondSlashBps
    );

    constructor(address arbitrator_) {
        if (arbitrator_ == address(0)) revert ProtocolErrors.ZeroAddress();
        arbitrator = arbitrator_;
    }

    function moduleType() external pure returns (bytes32) {
        return MODULE_TYPE;
    }

    function moduleVersion() external pure returns (uint32) {
        return MODULE_VERSION;
    }

    function submitRuling(bytes32 jobId, JobTypes.DisputeRuling calldata ruling) external {
        if (msg.sender != arbitrator) revert ProtocolErrors.Unauthorized(msg.sender);
        if (jobId == bytes32(0)) revert ProtocolErrors.InvalidRuling(jobId);
        if (rulingExists[jobId]) revert ProtocolErrors.RulingAlreadySubmitted(jobId);

        uint256 awardBps = uint256(ruling.clientAwardBps) + uint256(ruling.workerAwardBps);
        if (awardBps != BPS_DENOMINATOR) revert ProtocolErrors.InvalidBps(awardBps);
        if (ruling.clientBondSlashBps > BPS_DENOMINATOR) {
            revert ProtocolErrors.InvalidBps(ruling.clientBondSlashBps);
        }
        if (ruling.workerBondSlashBps > BPS_DENOMINATOR) {
            revert ProtocolErrors.InvalidBps(ruling.workerBondSlashBps);
        }
        if (ruling.rulingHash == bytes32(0)) revert ProtocolErrors.InvalidRuling(jobId);

        rulings[jobId] = ruling;
        rulingExists[jobId] = true;

        emit RulingSubmitted(
            jobId,
            ruling.rulingHash,
            ruling.clientAwardBps,
            ruling.workerAwardBps,
            ruling.clientBondSlashBps,
            ruling.workerBondSlashBps
        );
    }

    function getRuling(bytes32 jobId)
        external
        view
        returns (JobTypes.DisputeRuling memory ruling, bool exists)
    {
        ruling = rulings[jobId];
        exists = rulingExists[jobId];
    }
}
