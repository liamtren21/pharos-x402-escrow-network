# Pharos x402 Escrow Release 3A: Dispute Settlement Design

## Status

Approved design for the first Release 3 subsystem. This release adds a complete,
terminating dispute path to the existing `JobManager`, `EscrowVault`, frozen
module set, and receipt architecture.

## Goals

- Allow either job party to open a dispute during the challenge window.
- Commit dispute claims and Walrus-hosted evidence to Pharos Atlantic.
- Let a multisig-controlled dispute module publish a bounded ruling.
- Settle every locked payment and bond exactly once.
- Provide a permissionless timeout path when the multisig does not rule.
- Produce an immutable terminal receipt that indexers and clients can verify.

## Non-Goals

- Deploying or operating a production multisig service.
- On-chain storage of full evidence documents.
- Jury selection, token voting, appeals, or optimistic challenge games.
- Module registry governance, open offers, or autonomous agents. Those are
  separate Release 3 subsystems.
- Modifying the already deployed Release 1 contracts. Release 3A deploys a new
  compatible contract set alongside earlier releases.

## Architecture

`JobManager` remains the sole lifecycle coordinator. `EscrowVault` remains the
sole custodian and accepts settlement instructions only from its manager.
`ReceiptRegistry` remains the terminal receipt authority.

The frozen dispute module for a job is a new `MultisigDispute` contract. It
stores the configured multisig arbitrator and one ruling per job. The arbitrator
may be an EOA during local tests, but the Atlantic deployment configuration must
use a multisig contract address.

The module does not move funds or change job state. It only validates the
caller, records a ruling, and exposes that ruling to `JobManager`. This keeps
custody and allocation validation inside the existing core boundary.

## Data Model

### Dispute

Each job can have at most one dispute record:

- `openedBy`: client or worker address.
- `openedAt`: block timestamp.
- `resolutionDeadline`: `openedAt + disputeResolutionSeconds`.
- `claimHash`: nonzero hash of the canonical claim.
- `evidenceHash`: nonzero hash of the evidence manifest.
- `evidenceURI`: a nonempty Walrus URI that resolves to the encrypted or public
  evidence manifest.
- `resolved`: true only after ruling settlement or timeout settlement.

The URI is emitted in events and stored in the dispute record for discovery.
The hash is the authoritative integrity commitment.

### Ruling

A ruling contains:

- `clientAwardBps`
- `workerAwardBps`
- `clientBondSlashBps`
- `workerBondSlashBps`
- `rulingHash`

All BPS values are bounded by `10_000`.
`clientAwardBps + workerAwardBps` must equal `10_000`.
`rulingHash` must be nonzero and commits to the human-readable ruling and its
supporting evidence.

The module records at most one ruling for a job. A submitted ruling is final for
Release 3A and cannot be edited or appealed.

## Lifecycle

### Opening A Dispute

`openDispute(jobId, claimHash, evidenceHash, evidenceURI)` is callable only by
the job's client or worker.

It is valid when:

- the job is `Verifying` and the challenge deadline has not passed; or
- verification rejected the result and placed the job in `Disputed`, provided
  no dispute record exists yet.

For a rejected verification, `JobManager` records the rejection timestamp so
the same bounded dispute-opening window applies. Opening the dispute sets the
job state to `Disputed`, freezes normal acceptance and automatic settlement,
and emits `DisputeOpened`.

Evidence can be supplemented by either party before resolution through
`addDisputeEvidence(jobId, evidenceHash, evidenceURI)`. Supplemental evidence is
append-only and event-driven; the original claim commitment cannot be changed.

### Publishing A Ruling

The configured multisig calls the frozen dispute module's
`submitRuling(jobId, ruling)`. The module checks authorization, BPS bounds,
payment BPS total, nonzero ruling hash, and absence of a prior ruling. It emits
`RulingSubmitted`.

Publishing a ruling does not transfer funds. Anyone may subsequently call
`resolveDispute(jobId)`.

### Resolving A Dispute

`resolveDispute` reads the ruling from the job's frozen dispute module and
constructs a complete `JobTypes.Settlement`.

For locked payment `P`, client bond `CB`, and worker bond `WB`:

- `clientPayment = floor(P * clientAwardBps / 10_000)`
- `workerPaymentGross = P - clientPayment`
- `clientBondSlash = floor(CB * clientBondSlashBps / 10_000)`
- `workerBondSlash = floor(WB * workerBondSlashBps / 10_000)`
- `clientBondReturn = CB - clientBondSlash`
- `workerBondReturn = WB - workerBondSlash`
- `client receives clientPayment + clientBondReturn + workerBondSlash`
- `worker receives workerPaymentGross + workerBondReturn + clientBondSlash`,
  less the protocol fee described below

The subtraction form assigns any payment rounding remainder to the worker and
ensures the payment split is exact.

The frozen fee module quotes its normal fee against `workerPaymentGross`. The
fee is capped by that amount and transferred to the configured treasury.
No fee is charged against refunds, returned bonds, or slashed bonds.

`EscrowVault` performs its existing exact-allocation and exact-transfer checks,
marks the job finalized before external token transfers, and rejects any second
settlement attempt.

After vault settlement, `JobManager` marks the job `Settled`, marks the dispute
resolved, and records one terminal receipt.

### Timeout

After `resolutionDeadline`, if no ruling has been settled, anyone may call
`timeoutDispute(jobId)`.

The timeout path:

- returns the full payment and full client bond to the client;
- returns the full worker bond to the worker;
- charges no protocol fee;
- applies no slashing;
- marks the job `Refunded`;
- records a terminal timeout receipt.

This path is permissionless so an unavailable arbitrator cannot strand funds.
If a ruling was submitted before the deadline but not resolved, it can still be
resolved until the deadline. Once the deadline passes, timeout takes precedence
and the late ruling cannot be settled.

## Receipt Commitments

`SettlementReceipt` is extended with:

- `disputeClaimHash`
- `disputeEvidenceHash`
- `rulingHash`
- `settlementHash`

`settlementHash` commits to all recipients and amounts sent to the vault. For a
timeout, `rulingHash` is zero and the receipt records the claim and latest
evidence commitments. Existing non-dispute receipts populate dispute fields
with zero values.

Only terminal `Settled`, `Refunded`, or `Cancelled` states remain valid receipt
states. The receipt registry continues to reject duplicate receipts.

## Authorization And Replay Protection

- Only the client or worker can open a dispute or append evidence.
- Only the configured multisig can submit a ruling.
- The multisig address is constructor-configured and nonzero.
- A ruling is scoped to the dispute module deployment, chain, and `jobId`.
- Each job accepts one dispute, one ruling, and one terminal settlement.
- The vault remains callable only by its `JobManager`.
- No deployer-only withdrawal or emergency fund movement is introduced.

## Events

The contracts emit enough data for an indexer to reconstruct the dispute:

- `DisputeOpened(jobId, openedBy, claimHash, evidenceHash, evidenceURI, deadline)`
- `DisputeEvidenceAdded(jobId, submittedBy, evidenceHash, evidenceURI)`
- `RulingSubmitted(jobId, rulingHash, clientAwardBps, workerAwardBps, clientBondSlashBps, workerBondSlashBps)`
- `DisputeResolved(jobId, rulingHash, settlementHash)`
- `DisputeTimedOut(jobId, settlementHash)`

Large documents remain on Walrus; events contain only their URI and integrity
commitment.

## Error Handling

Dedicated custom errors cover unauthorized parties, duplicate disputes,
duplicate rulings, missing rulings, invalid evidence, invalid BPS, expired
challenge windows, premature timeout, late ruling, and already-resolved
disputes.

Validation occurs before state transitions or vault calls. Settlement follows
checks-effects-interactions, while both `JobManager` and `EscrowVault` retain
reentrancy guards.

## Testing

### Unit Tests

- Client and worker can open a dispute; third parties cannot.
- Disputes cannot open outside valid states or after the challenge deadline.
- Claim and evidence commitments must be nonzero and URI must be nonempty.
- Evidence is append-only and only job parties may add it.
- Only the multisig can submit one valid ruling.
- Invalid BPS totals, out-of-range slashing, and zero ruling hashes revert.
- Client win, worker win, and split rulings allocate all locked value exactly.
- Rounding, zero bonds, maximum bonds, and zero worker payment are covered.
- Protocol fees apply only to gross worker payment.
- Repeated resolution, timeout, or receipt creation reverts.
- Timeout refunds payment and returns both bonds without fee or slash.

### Fuzz And Invariant Tests

- Every successful terminal path conserves
  `payment + clientBond + workerBond`.
- Vault liability decreases by exactly the finalized job balance.
- A job can never produce more than one receipt or finalize more than once.
- No recipient receives more than the amount implied by a valid ruling.
- Arbitrary BPS and token amounts cannot create stranded dust.
- Fee-on-transfer and rebasing-token defenses remain effective.

### Atlantic Acceptance Tests

Deploy the Release 3A contract set and record transactions for:

1. Worker receives 100% of payment.
2. Client receives 100% of payment.
3. Payment and bonds are split using nontrivial BPS and slashing.
4. The arbitrator does not rule and permissionless timeout refunds the job.

Each scenario verifies contract state, vault balance, participant balance
deltas, receipt hash, evidence commitments, and indexer reconstruction.

## Deployment And Operations

- Use a new dedicated deployment wallet; do not reuse any previously exposed
  private key.
- Configure the Atlantic multisig address before deployment.
- Publish addresses, chain ID, bytecode hashes, constructor arguments, and
  transaction hashes in the deployment manifest.
- Extend the indexer and demo only after contract acceptance tests pass.
- Keep Release 1 and Release 2 manifests available for historical reads.

## Acceptance Criteria

Release 3A is complete when:

- all contract unit, fuzz, invariant, and adversarial-token tests pass;
- all four Atlantic dispute scenarios terminate and reconcile balances;
- every dispute reaches either ruled settlement or permissionless timeout;
- no path permits direct privileged vault withdrawal;
- the public indexer exposes dispute, evidence, ruling, and receipt records;
- the demo can replay the four verified scenarios from indexed testnet data.
