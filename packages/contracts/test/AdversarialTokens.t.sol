// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";

import {EscrowVault} from "../contracts/core/EscrowVault.sol";
import {JobManager} from "../contracts/core/JobManager.sol";
import {JobRegistry} from "../contracts/core/JobRegistry.sol";
import {ReceiptRegistry} from "../contracts/core/ReceiptRegistry.sol";
import {IDisputeModule} from "../contracts/interfaces/IDisputeModule.sol";
import {JobTypes} from "../contracts/libraries/JobTypes.sol";
import {ProtocolErrors} from "../contracts/libraries/ProtocolErrors.sol";
import {FeeOnTransferToken} from "../contracts/mocks/FeeOnTransferToken.sol";
import {MockERC20} from "../contracts/mocks/MockERC20.sol";
import {DirectHireAssignment} from "../contracts/modules/DirectHireAssignment.sol";
import {FixedPayment} from "../contracts/modules/FixedPayment.sol";
import {FlatBond} from "../contracts/modules/FlatBond.sol";
import {FlatFee} from "../contracts/modules/FlatFee.sol";
import {StaticContentVerifier} from "../contracts/modules/StaticContentVerifier.sol";

contract AdversarialDisputeModule is IDisputeModule {
    mapping(bytes32 jobId => JobTypes.DisputeRuling ruling) private rulings;

    function moduleType() external pure returns (bytes32) {
        return keccak256("PHAROS_DISPUTE_DESIGNATED");
    }

    function moduleVersion() external pure returns (uint32) {
        return 1;
    }

    function setRuling(bytes32 jobId, JobTypes.DisputeRuling calldata ruling) external {
        rulings[jobId] = ruling;
    }

    function getRuling(bytes32 jobId)
        external
        view
        returns (JobTypes.DisputeRuling memory ruling, bool exists)
    {
        ruling = rulings[jobId];
        exists = ruling.rulingHash != bytes32(0);
    }
}

contract AdversarialTokensTest is Test {
    uint256 internal constant CLIENT_KEY = 0xA11CE;
    bytes32 internal constant JOB_ID = keccak256("job");
    address internal constant MANAGER = address(0x1000);
    address internal constant WORKER = address(0x3000);
    address internal constant TREASURY = address(0x4000);
    bytes32 internal constant RESULT_HASH = keccak256("result");
    bytes32 internal constant CLAIM_HASH = keccak256("claim");
    bytes32 internal constant EVIDENCE_HASH = keccak256("evidence");

    address internal CLIENT;
    EscrowVault internal vault;

    function setUp() public {
        CLIENT = vm.addr(CLIENT_KEY);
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

    function test_DisputeResolveOutboundFeeRevertsAtomically() public {
        (
            JobManager manager,
            JobRegistry registry,
            EscrowVault managerVault,
            FeeOnTransferToken token,
            AdversarialDisputeModule disputeModule,
            bytes32 jobId
        ) = _openDispute();
        disputeModule.setRuling(
            jobId, JobTypes.DisputeRuling(5_000, 5_000, 0, 0, keccak256("ruling"))
        );
        token.setFeesEnabled(true);

        vm.expectRevert(
            abi.encodeWithSelector(
                ProtocolErrors.InvalidBalanceDelta.selector, 495 ether, 490.05 ether
            )
        );
        manager.resolveDispute(jobId);

        _assertDisputeSettlementRolledBack(
            manager, registry, managerVault, token, jobId
        );
    }

    function test_DisputeTimeoutOutboundFeeRevertsAtomically() public {
        (
            JobManager manager,
            JobRegistry registry,
            EscrowVault managerVault,
            FeeOnTransferToken token,,
            bytes32 jobId
        ) = _openDispute();
        vm.warp(uint256(manager.getDispute(jobId).resolutionDeadline) + 1);
        token.setFeesEnabled(true);

        vm.expectRevert(
            abi.encodeWithSelector(
                ProtocolErrors.InvalidBalanceDelta.selector, 1_050 ether, 1_039.5 ether
            )
        );
        manager.timeoutDispute(jobId);

        _assertDisputeSettlementRolledBack(
            manager, registry, managerVault, token, jobId
        );
    }

    function _openDispute()
        internal
        returns (
            JobManager manager,
            JobRegistry registry,
            EscrowVault managerVault,
            FeeOnTransferToken token,
            AdversarialDisputeModule disputeModule,
            bytes32 jobId
        )
    {
        manager = new JobManager(TREASURY);
        registry = manager.registry();
        managerVault = manager.vault();
        token = new FeeOnTransferToken();
        token.setFeesEnabled(false);
        disputeModule = new AdversarialDisputeModule();
        JobTypes.ModuleSet memory modules = JobTypes.ModuleSet({
            assignment: address(new DirectHireAssignment(WORKER)),
            payment: address(new FixedPayment()),
            verifier: address(new StaticContentVerifier(RESULT_HASH)),
            dispute: address(disputeModule),
            bond: address(new FlatBond(500, 250)),
            fee: address(new FlatFee())
        });
        token.mint(CLIENT, 1_050 ether);
        token.mint(WORKER, 25 ether);
        vm.prank(CLIENT);
        token.approve(address(managerVault), type(uint256).max);
        vm.prank(WORKER);
        token.approve(address(managerVault), type(uint256).max);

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
        bytes32 termsHash = manager.hashCanonicalTerms(terms);
        uint64 signatureDeadline = uint64(block.timestamp + 1 hours);
        bytes32 digest = manager.hashCreateJobIntent(CLIENT, termsHash, 0, signatureDeadline);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(CLIENT_KEY, digest);
        jobId = manager.createJob(
            terms, CLIENT, 0, signatureDeadline, abi.encodePacked(r, s, v)
        );
        vm.prank(CLIENT);
        manager.assignDirect(jobId, WORKER, modules);
        vm.prank(CLIENT);
        manager.fundJob(jobId);
        vm.prank(WORKER);
        manager.acceptAssignment(jobId);
        vm.prank(WORKER);
        manager.startWork(jobId);
        vm.prank(WORKER);
        manager.submitResult(jobId, RESULT_HASH, hex"1234");
        manager.verifyResult(jobId);
        vm.prank(CLIENT);
        manager.openDispute(jobId, CLAIM_HASH, EVIDENCE_HASH, "walrus://evidence");
    }

    function _assertDisputeSettlementRolledBack(
        JobManager manager,
        JobRegistry registry,
        EscrowVault managerVault,
        FeeOnTransferToken token,
        bytes32 jobId
    ) internal {
        assertFalse(manager.getDispute(jobId).resolved);
        assertEq(uint256(registry.getJob(jobId).state), uint256(JobTypes.JobState.Disputed));
        assertFalse(managerVault.isFinalized(jobId));
        assertEq(managerVault.outstandingLiability(address(token)), 1_075 ether);
        assertEq(token.balanceOf(address(managerVault)), 1_075 ether);
        ReceiptRegistry receiptRegistry = manager.receipts();
        vm.expectRevert(
            abi.encodeWithSelector(ProtocolErrors.UnknownReceipt.selector, jobId)
        );
        receiptRegistry.getReceipt(jobId);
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
