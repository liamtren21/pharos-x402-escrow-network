// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {JobTypes} from "../libraries/JobTypes.sol";
import {ProtocolErrors} from "../libraries/ProtocolErrors.sol";

contract JobRegistry {
    address public immutable manager;

    mapping(bytes32 jobId => JobTypes.Job job) private jobs;
    mapping(bytes32 jobId => bool exists) private existingJobs;
    mapping(address client => uint256 nonce) public clientNonce;

    event JobCreated(bytes32 indexed jobId, address indexed client, bytes32 indexed termsHash);
    event WorkerAssigned(bytes32 indexed jobId, address indexed worker);
    event JobStateChanged(
        bytes32 indexed jobId, JobTypes.JobState previous, JobTypes.JobState next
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

    function createJob(address client, JobTypes.JobTerms calldata terms)
        external
        onlyManager
        returns (bytes32 jobId)
    {
        if (client == address(0) || terms.paymentToken == address(0)) {
            revert ProtocolErrors.ZeroAddress();
        }
        if (
            terms.termsHash == bytes32(0) || terms.jobTypeHash == bytes32(0)
                || terms.verificationMethodHash == bytes32(0) || terms.specHash == bytes32(0)
                || terms.paymentAmount == 0 || terms.workDeadline <= block.timestamp
                || terms.challengeDeadlineSeconds == 0
        ) {
            revert ProtocolErrors.InvalidValue();
        }

        // The first job for each client uses nonce 1.
        uint256 nonce = ++clientNonce[client];
        jobId = keccak256(abi.encode(client, nonce, terms.termsHash, block.chainid, address(this)));
        if (existingJobs[jobId]) {
            revert ProtocolErrors.DuplicateJob(jobId);
        }

        JobTypes.Job storage job = jobs[jobId];
        job.client = client;
        job.state = JobTypes.JobState.Draft;
        job.terms = terms;
        existingJobs[jobId] = true;

        emit JobCreated(jobId, client, terms.termsHash);
    }

    function assignWorker(bytes32 jobId, address worker, JobTypes.ModuleSet calldata modules)
        external
        onlyManager
    {
        JobTypes.Job storage job = _getJob(jobId);
        if (worker == address(0)) {
            revert ProtocolErrors.ZeroAddress();
        }
        if (job.modulesFrozen) {
            revert ProtocolErrors.ModulesFrozen(jobId);
        }
        if (job.state != JobTypes.JobState.Draft && job.state != JobTypes.JobState.Open) {
            revert ProtocolErrors.InvalidState(job.state);
        }
        if (
            modules.assignment == address(0) || modules.payment == address(0)
                || modules.verifier == address(0) || modules.dispute == address(0)
                || modules.bond == address(0) || modules.fee == address(0)
        ) {
            revert ProtocolErrors.InvalidModuleSet();
        }

        JobTypes.JobState previous = job.state;
        job.worker = worker;
        job.modules = modules;
        job.modulesFrozen = true;
        job.state = JobTypes.JobState.Assigned;

        emit WorkerAssigned(jobId, worker);
        emit JobStateChanged(jobId, previous, JobTypes.JobState.Assigned);
    }

    function setState(bytes32 jobId, JobTypes.JobState next) external onlyManager {
        JobTypes.Job storage job = _getJob(jobId);
        JobTypes.JobState previous = job.state;
        if (previous == next) {
            revert ProtocolErrors.InvalidState(next);
        }
        job.state = next;
        emit JobStateChanged(jobId, previous, next);
    }

    function getJob(bytes32 jobId) external view returns (JobTypes.Job memory) {
        return _getJob(jobId);
    }

    function jobExists(bytes32 jobId) external view returns (bool) {
        return existingJobs[jobId];
    }

    function _getJob(bytes32 jobId) private view returns (JobTypes.Job storage job) {
        if (!existingJobs[jobId]) {
            revert ProtocolErrors.UnknownJob(jobId);
        }
        return jobs[jobId];
    }
}
