// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";

import {JobRegistry} from "../contracts/core/JobRegistry.sol";
import {JobTypes} from "../contracts/libraries/JobTypes.sol";
import {ProtocolErrors} from "../contracts/libraries/ProtocolErrors.sol";

contract JobRegistryTest is Test {
    event JobCreated(bytes32 indexed jobId, address indexed client, bytes32 indexed termsHash);
    event WorkerAssigned(bytes32 indexed jobId, address indexed worker);
    event JobStateChanged(bytes32 indexed jobId, JobTypes.JobState previous, JobTypes.JobState next);

    address internal constant MANAGER = address(0x1000);
    address internal constant CLIENT = address(0x2000);
    address internal constant WORKER = address(0x3000);
    address internal constant TOKEN = address(0x4000);

    JobRegistry internal registry;

    function setUp() public {
        registry = new JobRegistry(MANAGER);
    }

    function test_ManagerCreatesJobWithFrozenTerms() public {
        JobTypes.JobTerms memory terms = _validTerms();
        bytes32 expectedJobId = _expectedJobId(CLIENT, 1, terms.termsHash);

        vm.expectEmit(true, true, true, true);
        emit JobCreated(expectedJobId, CLIENT, terms.termsHash);
        bytes32 jobId = _createJob(CLIENT, terms);

        JobTypes.Job memory job = registry.getJob(jobId);
        assertEq(jobId, expectedJobId);
        assertEq(job.client, CLIENT);
        assertEq(job.worker, address(0));
        assertEq(uint256(job.state), uint256(JobTypes.JobState.Draft));
        _assertTermsEqual(job.terms, terms);
        _assertEmptyModules(job.modules);
        assertFalse(job.modulesFrozen);

        vm.prank(MANAGER);
        registry.setState(jobId, JobTypes.JobState.Open);
        _assertTermsEqual(registry.getJob(jobId).terms, terms);
    }

    function test_NonManagerCannotCreateJob() public {
        vm.expectRevert(abi.encodeWithSelector(ProtocolErrors.Unauthorized.selector, address(this)));
        registry.createJob(CLIENT, _validTerms());
    }

    function test_AssignmentFreezesWorkerAndModules() public {
        bytes32 jobId = _createJob(CLIENT, _validTerms());
        JobTypes.ModuleSet memory modules = _validModules();

        vm.expectEmit(true, true, false, true);
        emit WorkerAssigned(jobId, WORKER);
        vm.prank(MANAGER);
        registry.assignWorker(jobId, WORKER, modules);

        JobTypes.Job memory job = registry.getJob(jobId);
        assertEq(job.worker, WORKER);
        assertEq(uint256(job.state), uint256(JobTypes.JobState.Assigned));
        _assertModulesEqual(job.modules, modules);
        assertTrue(job.modulesFrozen);
    }

    function test_AssignmentEmitsWorkerAssignedAndJobStateChanged() public {
        bytes32 jobId = _createJob(CLIENT, _validTerms());

        vm.expectEmit(true, true, false, true);
        emit WorkerAssigned(jobId, WORKER);
        vm.expectEmit(true, false, false, true);
        emit JobStateChanged(jobId, JobTypes.JobState.Draft, JobTypes.JobState.Assigned);
        vm.prank(MANAGER);
        registry.assignWorker(jobId, WORKER, _validModules());
    }

    function test_AssignmentFromOpenSucceeds() public {
        bytes32 jobId = _createJob(CLIENT, _validTerms());
        JobTypes.ModuleSet memory modules = _validModules();
        vm.prank(MANAGER);
        registry.setState(jobId, JobTypes.JobState.Open);

        vm.prank(MANAGER);
        registry.assignWorker(jobId, WORKER, modules);

        JobTypes.Job memory job = registry.getJob(jobId);
        assertEq(job.worker, WORKER);
        assertEq(uint256(job.state), uint256(JobTypes.JobState.Assigned));
        _assertModulesEqual(job.modules, modules);
        assertTrue(job.modulesFrozen);
    }

    function test_CannotAssignTwice() public {
        bytes32 jobId = _createJob(CLIENT, _validTerms());
        JobTypes.ModuleSet memory modules = _validModules();
        vm.prank(MANAGER);
        registry.assignWorker(jobId, WORKER, modules);

        vm.expectRevert(abi.encodeWithSelector(ProtocolErrors.ModulesFrozen.selector, jobId));
        vm.prank(MANAGER);
        registry.assignWorker(jobId, address(0x3001), modules);
    }

    function test_RejectsZeroManager() public {
        vm.expectRevert(ProtocolErrors.ZeroAddress.selector);
        new JobRegistry(address(0));
    }

    function test_RejectsZeroClient() public {
        vm.expectRevert(ProtocolErrors.ZeroAddress.selector);
        vm.prank(MANAGER);
        registry.createJob(address(0), _validTerms());
    }

    function test_RejectsInvalidRequiredTermHashes() public {
        JobTypes.JobTerms memory terms = _validTerms();
        terms.termsHash = bytes32(0);
        _expectInvalidTerms(terms);

        terms = _validTerms();
        terms.jobTypeHash = bytes32(0);
        _expectInvalidTerms(terms);

        terms = _validTerms();
        terms.verificationMethodHash = bytes32(0);
        _expectInvalidTerms(terms);

        terms = _validTerms();
        terms.specHash = bytes32(0);
        _expectInvalidTerms(terms);
    }

    function test_RejectsZeroPaymentToken() public {
        JobTypes.JobTerms memory terms = _validTerms();
        terms.paymentToken = address(0);
        vm.expectRevert(ProtocolErrors.ZeroAddress.selector);
        vm.prank(MANAGER);
        registry.createJob(CLIENT, terms);
    }

    function test_RejectsZeroPaymentAmount() public {
        JobTypes.JobTerms memory terms = _validTerms();
        terms.paymentAmount = 0;
        _expectInvalidTerms(terms);
    }

    function test_RejectsExpiredWorkDeadline() public {
        JobTypes.JobTerms memory terms = _validTerms();
        terms.workDeadline = uint64(block.timestamp);
        _expectInvalidTerms(terms);
    }

    function test_RejectsZeroChallengeDeadline() public {
        JobTypes.JobTerms memory terms = _validTerms();
        terms.challengeDeadlineSeconds = 0;
        _expectInvalidTerms(terms);
    }

    function test_AcceptsZeroClientAndWorkerBonds() public {
        JobTypes.JobTerms memory terms = _validTerms();
        terms.clientBond = 0;
        terms.workerBond = 0;

        JobTypes.Job memory job = registry.getJob(_createJob(CLIENT, terms));
        assertEq(job.terms.clientBond, 0);
        assertEq(job.terms.workerBond, 0);
    }

    function test_RejectsInvalidAssignmentInputs() public {
        bytes32 jobId = _createJob(CLIENT, _validTerms());

        vm.expectRevert(ProtocolErrors.ZeroAddress.selector);
        vm.prank(MANAGER);
        registry.assignWorker(jobId, address(0), _validModules());

        JobTypes.ModuleSet memory modules = _validModules();
        modules.verifier = address(0);
        vm.expectRevert(ProtocolErrors.InvalidModuleSet.selector);
        vm.prank(MANAGER);
        registry.assignWorker(jobId, WORKER, modules);
    }

    function test_RejectsEachZeroModulePosition() public {
        bytes32 jobId = _createJob(CLIENT, _validTerms());
        JobTypes.ModuleSet memory modules = _validModules();
        modules.assignment = address(0);
        _expectInvalidModuleSet(jobId, modules);

        modules = _validModules();
        modules.payment = address(0);
        _expectInvalidModuleSet(jobId, modules);

        modules = _validModules();
        modules.verifier = address(0);
        _expectInvalidModuleSet(jobId, modules);

        modules = _validModules();
        modules.dispute = address(0);
        _expectInvalidModuleSet(jobId, modules);

        modules = _validModules();
        modules.bond = address(0);
        _expectInvalidModuleSet(jobId, modules);

        modules = _validModules();
        modules.fee = address(0);
        _expectInvalidModuleSet(jobId, modules);
    }

    function test_RejectsAssignmentOutsideDraftOrOpen() public {
        bytes32 jobId = _createJob(CLIENT, _validTerms());
        vm.prank(MANAGER);
        registry.setState(jobId, JobTypes.JobState.Funded);

        vm.expectRevert(
            abi.encodeWithSelector(ProtocolErrors.InvalidState.selector, JobTypes.JobState.Funded)
        );
        vm.prank(MANAGER);
        registry.assignWorker(jobId, WORKER, _validModules());
    }

    function test_UnknownJobMutationsRevert() public {
        bytes32 unknown = keccak256("unknown");

        vm.expectRevert(abi.encodeWithSelector(ProtocolErrors.UnknownJob.selector, unknown));
        vm.prank(MANAGER);
        registry.assignWorker(unknown, WORKER, _validModules());

        vm.expectRevert(abi.encodeWithSelector(ProtocolErrors.UnknownJob.selector, unknown));
        vm.prank(MANAGER);
        registry.setState(unknown, JobTypes.JobState.Open);
    }

    function test_ClientNonceAndDistinctDeterministicJobIds() public {
        JobTypes.JobTerms memory firstTerms = _validTerms();
        JobTypes.JobTerms memory secondTerms = _validTerms();
        secondTerms.termsHash = keccak256("second-terms");

        bytes32 first = _createJob(CLIENT, firstTerms);
        bytes32 second = _createJob(CLIENT, secondTerms);
        bytes32 otherClient = _createJob(address(0x2001), firstTerms);

        assertEq(first, _expectedJobId(CLIENT, 1, firstTerms.termsHash));
        assertEq(second, _expectedJobId(CLIENT, 2, secondTerms.termsHash));
        assertEq(otherClient, _expectedJobId(address(0x2001), 1, firstTerms.termsHash));
        assertTrue(first != second);
        assertTrue(first != otherClient);
        assertEq(registry.clientNonce(CLIENT), 2);
        assertEq(registry.clientNonce(address(0x2001)), 1);
        assertTrue(registry.jobExists(first));
    }

    function test_OnlyManagerCanAssignAndSetState() public {
        bytes32 jobId = _createJob(CLIENT, _validTerms());

        vm.expectRevert(abi.encodeWithSelector(ProtocolErrors.Unauthorized.selector, address(this)));
        registry.assignWorker(jobId, WORKER, _validModules());

        vm.expectRevert(abi.encodeWithSelector(ProtocolErrors.Unauthorized.selector, address(this)));
        registry.setState(jobId, JobTypes.JobState.Open);
    }

    function test_SetStateChangesOnlyStateAndEmitsEvent() public {
        JobTypes.JobTerms memory terms = _validTerms();
        bytes32 jobId = _createJob(CLIENT, terms);

        vm.expectEmit(true, false, false, true);
        emit JobStateChanged(jobId, JobTypes.JobState.Draft, JobTypes.JobState.Open);
        vm.prank(MANAGER);
        registry.setState(jobId, JobTypes.JobState.Open);

        JobTypes.Job memory job = registry.getJob(jobId);
        assertEq(uint256(job.state), uint256(JobTypes.JobState.Open));
        assertEq(job.client, CLIENT);
        assertEq(job.worker, address(0));
        _assertTermsEqual(job.terms, terms);
        _assertEmptyModules(job.modules);
        assertFalse(job.modulesFrozen);
    }

    function test_SetStateRejectsSameState() public {
        bytes32 jobId = _createJob(CLIENT, _validTerms());

        vm.expectRevert(
            abi.encodeWithSelector(ProtocolErrors.InvalidState.selector, JobTypes.JobState.Draft)
        );
        vm.prank(MANAGER);
        registry.setState(jobId, JobTypes.JobState.Draft);
    }

    function test_UnknownGetJobReverts() public {
        bytes32 unknown = keccak256("unknown");
        vm.expectRevert(abi.encodeWithSelector(ProtocolErrors.UnknownJob.selector, unknown));
        registry.getJob(unknown);
    }

    function _createJob(address client, JobTypes.JobTerms memory terms) internal returns (bytes32) {
        vm.prank(MANAGER);
        return registry.createJob(client, terms);
    }

    function _expectInvalidTerms(JobTypes.JobTerms memory terms) internal {
        vm.expectRevert(ProtocolErrors.InvalidValue.selector);
        vm.prank(MANAGER);
        registry.createJob(CLIENT, terms);
    }

    function _expectInvalidModuleSet(bytes32 jobId, JobTypes.ModuleSet memory modules) internal {
        vm.expectRevert(ProtocolErrors.InvalidModuleSet.selector);
        vm.prank(MANAGER);
        registry.assignWorker(jobId, WORKER, modules);
    }

    function _expectedJobId(address client, uint256 nonce, bytes32 termsHash)
        internal
        view
        returns (bytes32)
    {
        return keccak256(abi.encode(client, nonce, termsHash, block.chainid, address(registry)));
    }

    function _validTerms() internal view returns (JobTypes.JobTerms memory) {
        return JobTypes.JobTerms({
            termsHash: keccak256("terms"),
            jobTypeHash: keccak256("job-type"),
            verificationMethodHash: keccak256("verification-method"),
            paymentToken: TOKEN,
            paymentAmount: 1_000 ether,
            clientBond: 50 ether,
            workerBond: 25 ether,
            workDeadline: uint64(block.timestamp + 7 days),
            challengeDeadlineSeconds: uint64(2 days),
            specHash: keccak256("encrypted-spec")
        });
    }

    function _validModules() internal pure returns (JobTypes.ModuleSet memory) {
        return JobTypes.ModuleSet({
            assignment: address(0xA1),
            payment: address(0xA2),
            verifier: address(0xA3),
            dispute: address(0xA4),
            bond: address(0xA5),
            fee: address(0xA6)
        });
    }

    function _assertTermsEqual(JobTypes.JobTerms memory actual, JobTypes.JobTerms memory expected)
        internal
        pure
    {
        assertEq(actual.termsHash, expected.termsHash);
        assertEq(actual.jobTypeHash, expected.jobTypeHash);
        assertEq(actual.verificationMethodHash, expected.verificationMethodHash);
        assertEq(actual.paymentToken, expected.paymentToken);
        assertEq(actual.paymentAmount, expected.paymentAmount);
        assertEq(actual.clientBond, expected.clientBond);
        assertEq(actual.workerBond, expected.workerBond);
        assertEq(actual.workDeadline, expected.workDeadline);
        assertEq(actual.challengeDeadlineSeconds, expected.challengeDeadlineSeconds);
        assertEq(actual.specHash, expected.specHash);
    }

    function _assertModulesEqual(JobTypes.ModuleSet memory actual, JobTypes.ModuleSet memory expected)
        internal
        pure
    {
        assertEq(actual.assignment, expected.assignment);
        assertEq(actual.payment, expected.payment);
        assertEq(actual.verifier, expected.verifier);
        assertEq(actual.dispute, expected.dispute);
        assertEq(actual.bond, expected.bond);
        assertEq(actual.fee, expected.fee);
    }

    function _assertEmptyModules(JobTypes.ModuleSet memory modules) internal pure {
        assertEq(modules.assignment, address(0));
        assertEq(modules.payment, address(0));
        assertEq(modules.verifier, address(0));
        assertEq(modules.dispute, address(0));
        assertEq(modules.bond, address(0));
        assertEq(modules.fee, address(0));
    }
}
