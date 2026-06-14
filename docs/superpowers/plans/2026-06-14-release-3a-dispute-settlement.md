# Release 3A Dispute Settlement Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship a complete Pharos Atlantic dispute lifecycle with multisig rulings, bounded BPS settlement, Walrus evidence commitments, permissionless timeout, public indexing, and four verifiable demo scenarios.

**Architecture:** `JobManager` remains the lifecycle coordinator and the only caller allowed to settle `EscrowVault`. A frozen `MultisigDispute` module records one ruling per job but never moves funds; `JobManager` validates and converts the ruling into an exact settlement. Release 3A is deployed as a new contract set, while the SDK, Supabase indexer, gateway, and demo gain read/write support for dispute records and receipts.

**Tech Stack:** Solidity 0.8.28, OpenZeppelin 5, Hardhat 3, Foundry Solidity tests, TypeScript 6, viem, Vitest, Supabase PostgreSQL, Cloudflare Workers, React 19, Vite 8.

---

## File Map

### Contract Core

- Modify `packages/contracts/contracts/libraries/JobTypes.sol`: dispute records, bounded rulings, and receipt commitments.
- Modify `packages/contracts/contracts/libraries/ProtocolErrors.sol`: dedicated dispute errors.
- Modify `packages/contracts/contracts/interfaces/IDisputeModule.sol`: ruling lookup interface.
- Modify `packages/contracts/contracts/modules/DesignatedDispute.sol`: retain a compatible empty legacy module.
- Create `packages/contracts/contracts/modules/MultisigDispute.sol`: authorized one-ruling store.
- Modify `packages/contracts/contracts/core/JobManager.sol`: open, evidence, resolve, timeout, and allocation logic.
- Modify `packages/contracts/contracts/core/ReceiptRegistry.sol`: validate extended terminal receipts.
- Keep `packages/contracts/contracts/core/EscrowVault.sol` as the exact-allocation custody boundary; only add view/test support if required.

### Contract Tests

- Create `packages/contracts/test/MultisigDispute.t.sol`: module authorization and ruling validation.
- Create `packages/contracts/test/Disputes.t.sol`: lifecycle and settlement scenarios.
- Modify `packages/contracts/test/JobLifecycle.t.sol`: extended receipt and rejection-window behavior.
- Modify `packages/contracts/test/EscrowInvariant.t.sol`: dispute conservation and single-finalization invariants.
- Modify test-local `IDisputeModule` implementations to match the new interface.

### SDK And Deployment

- Modify `packages/sdk/src/abis.ts`: Release 3A functions, events, structs, and receipt fields.
- Create `packages/sdk/src/disputes.ts`: typed dispute reads and writes.
- Modify `packages/sdk/src/client.ts` and `packages/sdk/src/index.ts`: expose dispute client.
- Create `packages/sdk/test/disputes.integration.test.ts`: local vertical slice.
- Create `packages/contracts/ignition/modules/Release3A.ts`: new core and modules.
- Modify `packages/deployment/src/manifest.ts`: Release 3A schema.
- Create `packages/deployment/test/release3a-manifest.test.ts`.
- Create `scripts/deploy-release3a-atlantic.ts`, `scripts/check-release3a-atlantic.ts`, and `scripts/acceptance-release3a-atlantic.ts`.
- Modify root `package.json`: Release 3A commands.

### Indexer, Gateway, And Demo

- Create `supabase/migrations/20260614040000_release3a_disputes.sql`: dispute, evidence, and ruling projections.
- Modify `apps/indexer/src/types.ts`, `schema.ts`, and `projector.ts`: dispute event projection.
- Modify `apps/indexer/test/indexer.test.ts` and `schema.test.ts`.
- Modify gateway router/storage files to expose `/v1/disputes` and `/v1/disputes/:jobId`.
- Modify `apps/web/src/demo/model.ts`, `api.ts`, and `components/LiveDemo.tsx`: four Release 3A scenarios.
- Modify web tests to verify scenario rotation and changing metrics.

## Task 1: Establish A Clean Baseline

**Files:**
- Inspect: `package.json`
- Inspect: `packages/contracts/test/*.t.sol`
- Inspect: current worktree without modifying unrelated Release 2 files

- [ ] **Step 1: Record the existing dirty worktree**

Run:

```powershell
git status --short
```

Expected: existing Release 2 modifications and untracked files are visible. Do not reset, stash, or delete them.

- [ ] **Step 2: Run the current contract suite**

Run:

```powershell
npm run test:contracts
```

Expected: all existing contract tests pass before Release 3A edits.

- [ ] **Step 3: Run affected TypeScript suites**

Run:

```powershell
npm run test -w @pharos-escrow/sdk
npm run test -w @pharos-escrow/indexer
npm run test -w @pharos-escrow/gateway
npm run test -w @pharos-escrow/web
```

Expected: all existing SDK, indexer, gateway, and web tests pass.

- [ ] **Step 4: Commit only if baseline tooling requires a correction**

No commit is expected. If a test command itself is broken, make only the minimal tooling correction and commit it separately:

```powershell
git add package.json packages/contracts/package.json
git commit -m "chore: repair Release 3A test baseline"
```

## Task 2: Define Dispute Types And Errors

**Files:**
- Modify: `packages/contracts/contracts/libraries/JobTypes.sol`
- Modify: `packages/contracts/contracts/libraries/ProtocolErrors.sol`
- Modify: `packages/contracts/contracts/interfaces/IDisputeModule.sol`
- Modify: `packages/contracts/contracts/modules/DesignatedDispute.sol`
- Test: `packages/contracts/test/MultisigDispute.t.sol`

- [ ] **Step 1: Write a failing interface-shape test**

Create `MultisigDispute.t.sol` with a compile-time test using these values:

```solidity
function test_RulingCarriesPaymentAndBondBps() public pure {
    JobTypes.DisputeRuling memory ruling = JobTypes.DisputeRuling({
        clientAwardBps: 6_000,
        workerAwardBps: 4_000,
        clientBondSlashBps: 1_000,
        workerBondSlashBps: 2_000,
        rulingHash: keccak256("ruling")
    });
    assertEq(ruling.clientAwardBps + ruling.workerAwardBps, 10_000);
}
```

- [ ] **Step 2: Run the test and verify compilation fails**

Run:

```powershell
npm run test:contracts -- --grep "RulingCarriesPaymentAndBondBps"
```

Expected: FAIL because the new ruling fields do not exist.

- [ ] **Step 3: Add the exact data structures**

Add to `JobTypes.sol`:

```solidity
struct Dispute {
    address openedBy;
    uint64 openedAt;
    uint64 resolutionDeadline;
    bytes32 claimHash;
    bytes32 evidenceHash;
    string evidenceURI;
    bool resolved;
}

struct DisputeRuling {
    uint16 clientAwardBps;
    uint16 workerAwardBps;
    uint16 clientBondSlashBps;
    uint16 workerBondSlashBps;
    bytes32 rulingHash;
}
```

Extend `SettlementReceipt` with:

```solidity
bytes32 disputeClaimHash;
bytes32 disputeEvidenceHash;
bytes32 rulingHash;
bytes32 settlementHash;
```

Add errors to `ProtocolErrors.sol`:

```solidity
error DuplicateDispute(bytes32 jobId);
error UnknownDispute(bytes32 jobId);
error DisputeAlreadyResolved(bytes32 jobId);
error InvalidEvidence();
error InvalidBps(uint256 value);
error InvalidRuling(bytes32 jobId);
error MissingRuling(bytes32 jobId);
error RulingAlreadySubmitted(bytes32 jobId);
error ResolutionWindowExpired(uint256 deadline);
```

Replace the dispute interface with:

```solidity
interface IDisputeModule is IProtocolModule {
    function getRuling(bytes32 jobId)
        external
        view
        returns (JobTypes.DisputeRuling memory ruling, bool exists);
}
```

- [ ] **Step 4: Update existing test doubles and run contracts**

Change `DesignatedDispute.sol` and every test-local dispute module to implement
`getRuling` and return an empty ruling with `exists == false`.

Run:

```powershell
npm run test:contracts
```

Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add packages/contracts/contracts/libraries/JobTypes.sol packages/contracts/contracts/libraries/ProtocolErrors.sol packages/contracts/contracts/interfaces/IDisputeModule.sol packages/contracts/contracts/modules/DesignatedDispute.sol packages/contracts/test
git commit -m "feat: define bounded dispute records and rulings"
```

## Task 3: Implement The Multisig Ruling Module

**Files:**
- Create: `packages/contracts/contracts/modules/MultisigDispute.sol`
- Test: `packages/contracts/test/MultisigDispute.t.sol`

- [ ] **Step 1: Write failing authorization and validation tests**

Add tests that deploy with `ARBITRATOR = address(0xA11CE)` and assert:

```solidity
vm.expectRevert(abi.encodeWithSelector(ProtocolErrors.Unauthorized.selector, address(this)));
module.submitRuling(JOB_ID, validRuling);

vm.prank(ARBITRATOR);
module.submitRuling(JOB_ID, validRuling);
(JobTypes.DisputeRuling memory stored, bool exists) = module.getRuling(JOB_ID);
assertTrue(exists);
assertEq(stored.rulingHash, validRuling.rulingHash);
```

Also test zero arbitrator, zero job ID, payment BPS totals other than `10_000`, slash BPS over `10_000`, zero ruling hash, and duplicate submission.

- [ ] **Step 2: Run focused tests**

Run:

```powershell
npm run test:contracts -- --grep "MultisigDispute"
```

Expected: FAIL because `MultisigDispute` is missing.

- [ ] **Step 3: Implement the module**

The contract must expose:

```solidity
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
}
```

`submitRuling` must validate all conditions from Step 1, store once, then emit. `getRuling` returns the stored value and existence flag without reverting.

- [ ] **Step 4: Run focused and full tests**

Run:

```powershell
npm run test:contracts -- --grep "MultisigDispute"
npm run test:contracts
```

Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add packages/contracts/contracts/modules/MultisigDispute.sol packages/contracts/test/MultisigDispute.t.sol
git commit -m "feat: add multisig dispute ruling module"
```

## Task 4: Add Dispute Opening And Walrus Evidence

**Files:**
- Modify: `packages/contracts/contracts/core/JobManager.sol`
- Create: `packages/contracts/test/Disputes.t.sol`
- Modify: `packages/contracts/test/JobLifecycle.t.sol`

- [ ] **Step 1: Write failing lifecycle tests**

Cover these calls:

```solidity
vm.prank(CLIENT);
manager.openDispute(
    jobId,
    keccak256("claim"),
    keccak256("evidence-1"),
    "walrus://evidence-1"
);

vm.prank(WORKER);
manager.addDisputeEvidence(
    jobId,
    keccak256("evidence-2"),
    "walrus://evidence-2"
);
```

Assert state `Disputed`, correct timestamps, deadline, stored commitments, and emitted events. Assert third-party access, duplicate opening, zero hashes, empty URI, late challenge, and invalid states revert.

- [ ] **Step 2: Run focused tests**

Run:

```powershell
npm run test:contracts -- --grep "Dispute"
```

Expected: FAIL because lifecycle methods and storage are missing.

- [ ] **Step 3: Add manager storage and events**

Add:

```solidity
mapping(bytes32 => JobTypes.Dispute) private disputes;
mapping(bytes32 => uint256) public rejectedAt;

event DisputeOpened(
    bytes32 indexed jobId,
    address indexed openedBy,
    bytes32 indexed claimHash,
    bytes32 evidenceHash,
    string evidenceURI,
    uint64 resolutionDeadline
);
event DisputeEvidenceAdded(
    bytes32 indexed jobId,
    address indexed submittedBy,
    bytes32 indexed evidenceHash,
    string evidenceURI
);
```

Expose `getDispute(bytes32)` and implement party authorization in a focused `_onlyParty` helper.

- [ ] **Step 4: Implement opening-window behavior**

For accepted verification, require:

```solidity
uint256 challengeDeadline = verifiedAt[jobId] + job.terms.challengeDeadlineSeconds;
if (block.timestamp > challengeDeadline) {
    revert ProtocolErrors.DeadlinePassed(challengeDeadline);
}
```

For verifier rejection, set `rejectedAt[jobId] = block.timestamp`; use the same `challengeDeadlineSeconds` as the opening period. Set `resolutionDeadline` to the opening timestamp plus the frozen challenge duration. Opening from `Verifying` changes state to `Disputed`; opening from an already rejected `Disputed` state creates the missing record without a second transition.

- [ ] **Step 5: Run focused and regression tests**

Run:

```powershell
npm run test:contracts -- --grep "Dispute"
npm run test:contracts
```

Expected: PASS.

- [ ] **Step 6: Commit**

```powershell
git add packages/contracts/contracts/core/JobManager.sol packages/contracts/test/Disputes.t.sol packages/contracts/test/JobLifecycle.t.sol
git commit -m "feat: open disputes with Walrus evidence commitments"
```

## Task 5: Implement Bounded Settlement And Timeout

**Files:**
- Modify: `packages/contracts/contracts/core/JobManager.sol`
- Modify: `packages/contracts/contracts/core/EscrowVault.sol` only if a read helper is needed
- Modify: `packages/contracts/test/Disputes.t.sol`

- [ ] **Step 1: Write failing settlement tests**

Use locked values `payment = 1_000 ether`, `clientBond = 50 ether`, and `workerBond = 25 ether`.

For ruling `6_000/4_000`, `clientBondSlashBps = 1_000`, and `workerBondSlashBps = 2_000`, assert:

```solidity
assertEq(clientPayment, 600 ether);
assertEq(workerPaymentGross, 400 ether);
assertEq(clientBondSlash, 5 ether);
assertEq(workerBondSlash, 5 ether);
assertEq(clientBondReturn, 45 ether);
assertEq(workerBondReturn, 20 ether);
```

With the existing 1% fee, final transfers are:

```solidity
assertEq(clientDelta, 650 ether);
assertEq(workerDelta, 421 ether);
assertEq(treasuryDelta, 4 ether);
```

The total is exactly `1_075 ether`.

- [ ] **Step 2: Write failing timeout tests**

After the resolution deadline, assert any address can call:

```solidity
manager.timeoutDispute(jobId);
```

Expected deltas: client `1_050 ether`, worker `25 ether`, treasury `0`, vault liability `0`, state `Refunded`.

- [ ] **Step 3: Run focused tests**

Run:

```powershell
npm run test:contracts -- --grep "ResolveDispute|TimeoutDispute"
```

Expected: FAIL because resolution functions are missing.

- [ ] **Step 4: Implement exact settlement calculation**

Add `resolveDispute(bytes32)` and compute:

```solidity
uint256 clientPayment =
    Math.mulDiv(locked.paymentAmount, ruling.clientAwardBps, 10_000);
uint256 workerPaymentGross = locked.paymentAmount - clientPayment;
uint256 clientBondSlash =
    Math.mulDiv(locked.clientBond, ruling.clientBondSlashBps, 10_000);
uint256 workerBondSlash =
    Math.mulDiv(locked.workerBond, ruling.workerBondSlashBps, 10_000);
uint256 fee = IFeeModule(job.modules.fee).quoteFee(workerPaymentGross, false);
```

Construct:

```solidity
JobTypes.Settlement memory settlement = JobTypes.Settlement({
    workerRecipient: job.worker,
    workerPayment: workerPaymentGross - fee + clientBondSlash,
    clientRecipient: job.client,
    clientRefund: clientPayment + (locked.clientBond - clientBondSlash)
        + workerBondSlash,
    workerBondRecipient: job.worker,
    workerBondRefund: locked.workerBond - workerBondSlash,
    treasury: treasury,
    treasuryFee: fee
});
```

Validate the ruling again in `JobManager`, mark the dispute resolved before the vault call, call `vault.settle`, set state `Settled`, and emit `DisputeResolved`.

- [ ] **Step 5: Implement permissionless timeout**

`timeoutDispute` must require `block.timestamp > resolutionDeadline`, no prior resolution, and then:

```solidity
dispute.resolved = true;
vault.refund(jobId, job.client);
registry.setState(jobId, JobTypes.JobState.Refunded);
```

Before calling `vault.refund`, construct a canonical refund `Settlement` only for
hashing: payment plus client bond to the client, worker bond to the worker, and
zero treasury fee. Emit `DisputeTimedOut` with that settlement hash and record
the same hash in the terminal receipt. A late ruling must not override timeout.

- [ ] **Step 6: Run all contract tests**

Run:

```powershell
npm run test:contracts
```

Expected: PASS with client-win, worker-win, split, rounding, duplicate resolution, premature timeout, and late-ruling coverage.

- [ ] **Step 7: Commit**

```powershell
git add packages/contracts/contracts/core/JobManager.sol packages/contracts/contracts/core/EscrowVault.sol packages/contracts/test/Disputes.t.sol
git commit -m "feat: settle bounded dispute rulings and timeouts"
```

## Task 6: Extend Receipts And Prove Invariants

**Files:**
- Modify: `packages/contracts/contracts/core/JobManager.sol`
- Modify: `packages/contracts/contracts/core/ReceiptRegistry.sol`
- Modify: `packages/contracts/test/ReceiptRegistry.t.sol`
- Modify: `packages/contracts/test/EscrowInvariant.t.sol`
- Modify: `packages/contracts/test/AdversarialTokens.t.sol`

- [ ] **Step 1: Write failing receipt tests**

Assert ruled receipts contain claim, latest evidence, ruling, and settlement hashes. Assert timeout receipts contain claim and evidence hashes, zero ruling hash, and a nonzero settlement hash.

- [ ] **Step 2: Run receipt tests**

Run:

```powershell
npm run test:contracts -- --grep "Receipt"
```

Expected: FAIL until all receipt constructors provide the extended fields.

- [ ] **Step 3: Centralize settlement hashing**

Add:

```solidity
function _settlementHash(JobTypes.Settlement memory settlement)
    private
    pure
    returns (bytes32)
{
    return keccak256(abi.encode(settlement));
}
```

Extend `_recordReceipt` parameters so normal, dispute, and timeout paths explicitly pass the four dispute commitment fields. Do not infer a ruling for non-dispute settlements.

- [ ] **Step 4: Add conservation and finalization properties**

Fuzz arbitrary values within token limits and valid BPS. For every successful settlement assert:

```solidity
assertEq(
    clientDelta + workerDelta + treasuryDelta,
    payment + clientBond + workerBond
);
assertEq(vault.outstandingLiability(address(token)), 0);
assertTrue(vault.isFinalized(jobId));
```

Add repeated resolve/timeout calls to the invariant handler and assert one terminal receipt remains.

- [ ] **Step 5: Run contract suite twice**

Run:

```powershell
npm run test:contracts
npm run test:contracts
```

Expected: both runs PASS, including adversarial token tests.

- [ ] **Step 6: Commit**

```powershell
git add packages/contracts/contracts/core packages/contracts/test
git commit -m "test: prove dispute settlement conservation"
```

## Task 7: Add Release 3A SDK Support

**Files:**
- Modify: `packages/sdk/src/abis.ts`
- Create: `packages/sdk/src/disputes.ts`
- Modify: `packages/sdk/src/client.ts`
- Modify: `packages/sdk/src/index.ts`
- Create: `packages/sdk/test/disputes.integration.test.ts`

- [ ] **Step 1: Write a failing SDK vertical-slice test**

The test deploys `JobManager` and `MultisigDispute`, creates a job, reaches `Verifying`, opens a dispute as client, submits a ruling as arbitrator, resolves as relayer, and verifies the extended receipt.

Use:

```ts
await clientSdk.disputes.open(jobId, {
  claimHash,
  evidenceHash,
  evidenceURI: "walrus://sdk-evidence",
});
await arbitratorSdk.disputes.submitRuling(jobId, ruling);
await relayerSdk.disputes.resolve(jobId);
```

- [ ] **Step 2: Run the SDK test**

Run:

```powershell
npm run test -w @pharos-escrow/sdk -- disputes.integration.test.ts
```

Expected: FAIL because the dispute client does not exist.

- [ ] **Step 3: Add exact ABI entries**

Add manager ABI entries for `getDispute`, `openDispute`, `addDisputeEvidence`, `resolveDispute`, `timeoutDispute`, and all five dispute events. Add `multisigDisputeAbi` with `arbitrator`, `submitRuling`, and `getRuling`. Extend receipt tuple components in declaration order.

- [ ] **Step 4: Implement the typed client**

Export:

```ts
export interface OpenDisputeRequest {
  claimHash: Hash;
  evidenceHash: Hash;
  evidenceURI: string;
}

export interface DisputeRuling {
  clientAwardBps: number;
  workerAwardBps: number;
  clientBondSlashBps: number;
  workerBondSlashBps: number;
  rulingHash: Hash;
}
```

`createDisputeClient` exposes `get`, `open`, `addEvidence`, `submitRuling`, `resolve`, and `timeout`, waiting for each transaction receipt.

- [ ] **Step 5: Run SDK and workspace builds**

Run:

```powershell
npm run test -w @pharos-escrow/sdk
npm run build -w @pharos-escrow/sdk
```

Expected: PASS.

- [ ] **Step 6: Commit**

```powershell
git add packages/sdk
git commit -m "feat: add Release 3A dispute SDK"
```

## Task 8: Project Disputes Into Supabase And Gateway

**Files:**
- Create: `supabase/migrations/20260614040000_release3a_disputes.sql`
- Modify: `apps/indexer/src/types.ts`
- Modify: `apps/indexer/src/schema.ts`
- Modify: `apps/indexer/src/projector.ts`
- Modify: `apps/indexer/test/indexer.test.ts`
- Modify: `apps/indexer/test/schema.test.ts`
- Modify relevant files under: `apps/gateway/src`
- Modify gateway tests under: `apps/gateway/test`

- [ ] **Step 1: Write failing indexer tests**

Add event kinds:

```ts
type Release3AEventKind =
  | "DisputeOpened"
  | "DisputeEvidenceAdded"
  | "RulingSubmitted"
  | "DisputeResolved"
  | "DisputeTimedOut";
```

Assert opening projects to `disputes`, supplemental evidence to `dispute_evidence`, ruling to `dispute_rulings`, and terminal events update the dispute by `jobId`.

- [ ] **Step 2: Run indexer tests**

Run:

```powershell
npm run test -w @pharos-escrow/indexer
```

Expected: FAIL because event mappings and tables are missing.

- [ ] **Step 3: Create the SQL projection**

Create tables with deterministic keys:

```sql
create table public.disputes (
  job_id text primary key,
  opened_by text not null,
  claim_hash text not null,
  evidence_hash text not null,
  evidence_uri text not null,
  resolution_deadline bigint not null,
  status text not null check (status in ('open', 'resolved', 'timed_out')),
  ruling_hash text,
  settlement_hash text,
  source_block bigint not null,
  transaction_hash text not null
);

create table public.dispute_evidence (
  event_id text primary key,
  job_id text not null references public.disputes(job_id),
  submitted_by text not null,
  evidence_hash text not null,
  evidence_uri text not null,
  source_block bigint not null,
  transaction_hash text not null
);

create table public.dispute_rulings (
  job_id text primary key references public.disputes(job_id),
  ruling_hash text not null,
  client_award_bps integer not null,
  worker_award_bps integer not null,
  client_bond_slash_bps integer not null,
  worker_bond_slash_bps integer not null,
  source_block bigint not null,
  transaction_hash text not null
);
```

Enable RLS, grant public `select`, and grant service role writes following the Release 2 migrations.

- [ ] **Step 4: Implement projector mappings**

Use event ID for evidence rows and `jobId` for dispute/ruling conflict keys. Terminal events must upsert `status`, `rulingHash`, and `settlementHash` without deleting opening metadata.

- [ ] **Step 5: Add gateway read endpoints**

Expose:

```text
GET /v1/disputes
GET /v1/disputes/:jobId
```

The detail response contains the dispute, ordered evidence, and optional ruling. Validate `jobId` as `0x` plus 64 hex characters and return `400` for malformed IDs, `404` for absent rows, and `503` for Supabase failures.

- [ ] **Step 6: Run indexer and gateway tests**

Run:

```powershell
npm run test -w @pharos-escrow/indexer
npm run test -w @pharos-escrow/gateway
npm run build -w @pharos-escrow/indexer
npm run build -w @pharos-escrow/gateway
```

Expected: PASS.

- [ ] **Step 7: Commit**

```powershell
git add supabase/migrations/20260614040000_release3a_disputes.sql apps/indexer apps/gateway
git commit -m "feat: index and expose Release 3A disputes"
```

## Task 9: Add Release 3A Deployment And Safety Checks

**Files:**
- Create: `packages/contracts/ignition/modules/Release3A.ts`
- Modify: `packages/deployment/src/manifest.ts`
- Create: `packages/deployment/test/release3a-manifest.test.ts`
- Create: `scripts/deploy-release3a-atlantic.ts`
- Create: `scripts/check-release3a-atlantic.ts`
- Modify: `package.json`

- [ ] **Step 1: Write failing manifest tests**

Require nonzero Release 3A addresses, deployment block, multisig arbitrator, and no secret-like keys. Assert malformed or EOA-unverified deployment output is rejected by the checker.

- [ ] **Step 2: Run deployment tests**

Run:

```powershell
npm run test -w @pharos-escrow/deployment
```

Expected: FAIL because the Release 3A schema is missing.

- [ ] **Step 3: Define the Ignition module**

Deploy a fresh `JobManager`, token, assignment, payment, verifier, `MultisigDispute`, bond, and fee module. Constructor parameters are:

```ts
const treasury = module.getParameter("treasury");
const arbitrator = module.getParameter("arbitrator");
const worker = module.getParameter("worker");
const expectedResultHash = module.getParameter("expectedResultHash");
```

Return all core and module futures needed by the manifest.

- [ ] **Step 4: Enforce secret and multisig preflight**

`deploy-release3a-atlantic.ts` must require:

```ts
PHAROS_DEPLOYER_PRIVATE_KEY
PHAROS_RELEASE3_MULTISIG_ADDRESS
PHAROS_RELEASE3_TREASURY_ADDRESS
PHAROS_RELEASE3_WORKER_ADDRESS
```

Reject a multisig address when `publicClient.getBytecode({ address })` returns `undefined` or `"0x"`. Never print or serialize the private key. Use a new deployment ID default such as `atlantic-release-3a`.

- [ ] **Step 5: Add scripts**

Add:

```json
"deploy:release3a:atlantic": "tsx scripts/deploy-release3a-atlantic.ts",
"check:release3a:atlantic": "tsx scripts/check-release3a-atlantic.ts",
"acceptance:release3a:atlantic": "tsx scripts/acceptance-release3a-atlantic.ts"
```

- [ ] **Step 6: Run local checks without deploying**

Run:

```powershell
npm run test -w @pharos-escrow/deployment
npm run build
npm run check:release3a:atlantic
```

Expected: tests/build PASS; checker exits with a clear missing-manifest message before deployment.

- [ ] **Step 7: Commit**

```powershell
git add packages/contracts/ignition/modules/Release3A.ts packages/deployment scripts/deploy-release3a-atlantic.ts scripts/check-release3a-atlantic.ts package.json
git commit -m "feat: add safe Release 3A Atlantic deployment"
```

## Task 10: Deploy And Run Four Atlantic Acceptance Scenarios

**Files:**
- Create: `scripts/acceptance-release3a-atlantic.ts`
- Create after successful deployment: `deployments/atlantic-release3a.json`
- Create: `docs/deployment/release3a-atlantic.md`

- [ ] **Step 1: Implement reusable scenario assertions**

The acceptance script must record pre/post balances and assert:

```ts
clientDelta + workerDelta + treasuryDelta ===
  paymentAmount + clientBond + workerBond
```

For each scenario, verify job state, vault finalization, receipt hash, claim/evidence/ruling commitments, and transaction status.

- [ ] **Step 2: Implement the four scenarios**

Run:

1. Worker award `0/10000`, no slashing.
2. Client award `10000/0`, no slashing.
3. Split `6000/4000`, client slash `1000`, worker slash `2000`.
4. No ruling; advance beyond resolution deadline and call permissionless timeout.

Use distinct job IDs, claim hashes, evidence URIs, and ruling hashes.

- [ ] **Step 3: Configure a new deployment wallet and multisig**

Set local environment variables without committing them. Do not use the private key previously posted in chat. Fund the new deployer with Atlantic test tokens and confirm the multisig address has bytecode.

- [ ] **Step 4: Deploy and verify**

Run:

```powershell
npm run deploy:release3a:atlantic
npm run check:release3a:atlantic
```

Expected: deployment manifest written; every configured address has bytecode and expected module type/version.

- [ ] **Step 5: Run acceptance**

Run:

```powershell
npm run acceptance:release3a:atlantic
```

Expected: four PASS results with transaction hashes and exact balance reconciliation.

- [ ] **Step 6: Document public evidence**

Write contract addresses, deployment block, transaction hashes, receipt hashes, and explorer links to `docs/deployment/release3a-atlantic.md`. Include no secrets or local environment values.

- [ ] **Step 7: Commit deployment evidence**

```powershell
git add scripts/acceptance-release3a-atlantic.ts deployments/atlantic-release3a.json docs/deployment/release3a-atlantic.md
git commit -m "deploy: publish Release 3A Atlantic evidence"
```

## Task 11: Publish Indexer/Gateway And Upgrade The Demo

**Files:**
- Modify: `apps/web/src/demo/model.ts`
- Modify: `apps/web/src/demo/api.ts`
- Modify: `apps/web/src/components/LiveDemo.tsx`
- Modify: `apps/web/src/components/DemoMetrics.tsx`
- Modify: `apps/web/test/demo-model.test.ts`
- Modify: `apps/web/test/demo-api.test.ts`
- Modify: `apps/web/test/live-demo.test.tsx`
- Modify Cloudflare/Supabase deployment configuration already used by Release 2

- [ ] **Step 1: Write failing scenario tests**

Replace the Release 2-only scenario set with:

```ts
[
  "happy",
  "dispute-worker-win",
  "dispute-client-win",
  "dispute-split",
  "dispute-timeout",
  "security",
  "recovery",
  "auto",
]
```

Assert each dispute scenario displays indexed job ID, status, allocation, evidence URI, ruling hash or timeout status, and changes metrics at the settlement stage.

- [ ] **Step 2: Run web tests**

Run:

```powershell
npm run test -w @pharos-escrow/web
```

Expected: FAIL because the new scenarios are not modeled.

- [ ] **Step 3: Extend the public snapshot**

Add typed dispute rows to `DemoSnapshot` and fetch `/v1/disputes`. A failed dispute fetch marks the indexer degraded but does not reset live Release 2 metrics to zero.

- [ ] **Step 4: Add deterministic scenario projection**

Map the four acceptance records into the existing six-stage walkthrough. At settlement:

- worker win increments completed, verified, and settled value;
- client win increments completed and disputed, with zero worker award;
- split shows exact client/worker/treasury allocation;
- timeout increments completed/refunded and displays zero fee/slash.

Auto mode rotates through all non-`auto` scenarios in declared order.

- [ ] **Step 5: Apply Supabase migration and publish the gateway**

Apply `20260614040000_release3a_disputes.sql`, configure the Release 3A deployment block and addresses, deploy the Cloudflare Worker, then verify:

```text
GET /v1/health
GET /v1/disputes
GET /v1/disputes/<known-job-id>
```

Expected: HTTP 200 with CORS headers from the public Pages origin.

- [ ] **Step 6: Run all tests and build**

Run:

```powershell
npm test
npm run build
```

Expected: all workspace tests and builds PASS.

- [ ] **Step 7: Deploy Pages and smoke test**

Deploy the existing web project, open:

```text
https://pharos-x402-escrow-demo.pages.dev/
```

Verify scenario selection, automatic looping, changing metrics, indexed evidence links, mobile layout, no console errors, and no overlapping UI.

- [ ] **Step 8: Commit**

```powershell
git add apps/web apps/gateway apps/indexer docs/release-status.md
git commit -m "feat: publish Release 3A dispute demo"
```

## Task 12: Final Release 3A Verification

**Files:**
- Modify: `docs/release-status.md`
- Verify all Release 3A source, deployment, and public surfaces

- [ ] **Step 1: Run the complete local gate**

Run:

```powershell
npm test
npm run build
git diff --check
```

Expected: all PASS and no whitespace errors.

- [ ] **Step 2: Run public checks**

Run:

```powershell
npm run check:release3a:atlantic
npm run acceptance:release3a:atlantic
```

Expected: bytecode checks and all four scenarios PASS.

- [ ] **Step 3: Verify public HTTP surfaces**

Check the Pages demo, gateway health, dispute list, known dispute detail, AgentRegistry, ReputationRegistry, and Release 3A contract explorer links. Expected: HTTP 200 and canonical Release 3A addresses.

- [ ] **Step 4: Update release status precisely**

Mark Release 3A dispute settlement complete. Keep module governance, open offers, autonomous agents, production monitoring, multisig operations, and external audit listed as remaining work; do not call the full protocol production-complete.

- [ ] **Step 5: Inspect the final worktree**

Run:

```powershell
git status --short
git log --oneline -12
```

Expected: Release 3A commits are present; unrelated pre-existing changes remain untouched and are reported.

- [ ] **Step 6: Commit status documentation**

```powershell
git add docs/release-status.md
git commit -m "docs: record Release 3A verification"
```
