// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";

import {EscrowVault} from "../contracts/core/EscrowVault.sol";
import {JobManager} from "../contracts/core/JobManager.sol";
import {JobRegistry} from "../contracts/core/JobRegistry.sol";
import {IDisputeModule} from "../contracts/interfaces/IDisputeModule.sol";
import {JobTypes} from "../contracts/libraries/JobTypes.sol";
import {DirectHireAssignment} from "../contracts/modules/DirectHireAssignment.sol";
import {FixedPayment} from "../contracts/modules/FixedPayment.sol";
import {FlatBond} from "../contracts/modules/FlatBond.sol";
import {FlatFee} from "../contracts/modules/FlatFee.sol";
import {StaticContentVerifier} from "../contracts/modules/StaticContentVerifier.sol";
import {MockERC20} from "../contracts/mocks/MockERC20.sol";

contract InvariantDisputeModule is IDisputeModule {
    function moduleType() external pure returns (bytes32) {
        return keccak256("PHAROS_DISPUTE_DESIGNATED");
    }

    function moduleVersion() external pure returns (uint32) {
        return 1;
    }

    function getRuling(bytes32)
        external
        pure
        returns (JobTypes.DisputeRuling memory ruling, bool exists)
    {
        ruling = JobTypes.DisputeRuling(0, 0, 0, 0, bytes32(0));
        exists = false;
    }
}

contract EscrowInvariantTest is Test {
    uint256 internal constant CLIENT_KEY = 0xB0B;
    address internal constant WORKER = address(0x3000);
    address internal constant TREASURY = address(0x4000);
    bytes32 internal constant RESULT_HASH = keccak256("result");

    address internal CLIENT;
    JobManager internal manager;
    JobRegistry internal registry;
    EscrowVault internal vault;
    MockERC20 internal token;
    bytes32 internal openJobId;
    bytes32 internal terminalJobId;
    JobTypes.ModuleSet internal frozenModules;

    function setUp() public {
        CLIENT = vm.addr(CLIENT_KEY);
        manager = new JobManager(TREASURY);
        registry = manager.registry();
        vault = manager.vault();
        token = new MockERC20();
        frozenModules = JobTypes.ModuleSet({
            assignment: address(new DirectHireAssignment(WORKER)),
            payment: address(new FixedPayment()),
            verifier: address(new StaticContentVerifier(RESULT_HASH)),
            dispute: address(new InvariantDisputeModule()),
            bond: address(new FlatBond(500, 250)),
            fee: address(new FlatFee())
        });
        token.mint(CLIENT, 2_100 ether);
        token.mint(WORKER, 50 ether);
        vm.prank(CLIENT);
        token.approve(address(vault), type(uint256).max);
        vm.prank(WORKER);
        token.approve(address(vault), type(uint256).max);

        openJobId = _createAssignFund();
        terminalJobId = _createAssignFund();
        vm.prank(WORKER);
        manager.acceptAssignment(terminalJobId);
        vm.prank(WORKER);
        manager.startWork(terminalJobId);
        vm.prank(WORKER);
        manager.submitResult(terminalJobId, RESULT_HASH, "");
        manager.verifyResult(terminalJobId);
        vm.prank(CLIENT);
        manager.acceptResult(terminalJobId);

        targetContract(address(manager));
    }

    function invariant_VaultBalanceEqualsOpenJobLiabilities() public view {
        assertEq(token.balanceOf(address(vault)), vault.outstandingLiability(address(token)));
        assertEq(vault.outstandingLiability(address(token)), 1_050 ether);
    }

    function invariant_TerminalJobsCannotTransition() public view {
        assertEq(
            uint256(registry.getJob(terminalJobId).state), uint256(JobTypes.JobState.Settled)
        );
        assertTrue(vault.isFinalized(terminalJobId));
    }

    function invariant_ModuleAddressesRemainFrozenAfterAssignment() public view {
        JobTypes.Job memory job = registry.getJob(openJobId);
        assertTrue(job.modulesFrozen);
        assertEq(job.modules.assignment, frozenModules.assignment);
        assertEq(job.modules.payment, frozenModules.payment);
        assertEq(job.modules.verifier, frozenModules.verifier);
        assertEq(job.modules.dispute, frozenModules.dispute);
        assertEq(job.modules.bond, frozenModules.bond);
        assertEq(job.modules.fee, frozenModules.fee);
    }

    function _createAssignFund() internal returns (bytes32 jobId) {
        JobTypes.CanonicalJobTerms memory terms = JobTypes.CanonicalJobTerms({
            schema: "pharos.escrow.job.v1",
            jobType: "digital.audit.v1",
            verificationMethod: "content.audit.v1",
            paymentToken: address(token),
            paymentAmount: 1_000 ether,
            clientBond: 50 ether,
            workerBond: 25 ether,
            workDeadline: uint64(block.timestamp + 1 days),
            challengeDeadlineSeconds: 1 hours,
            spec: JobTypes.ArtifactRef({
                blobId: "walrus-blob",
                contentHash: keccak256("content"),
                schema: "audit.spec.v1",
                accessPolicyHash: keccak256("policy")
            })
        });
        bytes32 signedHash = manager.hashCanonicalTerms(terms);
        uint256 nonce = manager.createJobNonce(CLIENT);
        uint64 deadline = uint64(block.timestamp + 1 hours);
        bytes32 digest = manager.hashCreateJobIntent(CLIENT, signedHash, nonce, deadline);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(CLIENT_KEY, digest);
        jobId = manager.createJob(terms, CLIENT, nonce, deadline, abi.encodePacked(r, s, v));
        vm.prank(CLIENT);
        manager.assignDirect(jobId, WORKER, frozenModules);
        vm.prank(CLIENT);
        manager.fundJob(jobId);
    }
}
