# Release Status

## Atlantic Release 1

Status: deployed and operational.

- Pharos Atlantic chain ID: `688689`
- Deployment manifest: `deployments/atlantic.json`
- JobManager: `0xb05882A5eFe8a9deBBE826Ed35cb1fdd3445a18c`
- Acceptance job: `0xd68745756dda19f7241bea23cf0a6fcf929a20535d396015890b33a4fc5a4d64`
- Acceptance terminal state: `Settled`
- Acceptance receipt hash: independently verified

Implemented:

- EIP-712 client create intent and relayed creation
- direct-hire assignment with frozen modules
- ERC-20 payment plus symmetric client/worker bonds
- exact escrow accounting and aggregate solvency invariants
- worker acceptance, start, result submission, static verification, and settlement
- deterministic terminal receipts
- TypeScript protocol package and SDK
- restricted service-wallet API
- MetaMask dashboard
- Atlantic deployment, bootstrap, verification, and acceptance scripts

## Atlantic Release 2

Status: deployed and operational.

- Deployment manifest: `deployments/atlantic-release2.json`
- AgentRegistry: `0xc20bd980139688894736d74d0E35975C8D6ae76E`
- ReputationRegistry: `0x7Fc3dB3E5D8dcB70281a6C6f4Fb885Bf462BfBAB`
- Deployment block: `24131191`
- Worker: `https://pharos-x402-gateway.maixuancanh-pharos.workers.dev`
- Supabase project: `ayaafoyurgzwekkdkkxw`
- Walrus network: Testnet

Implemented and verified:

- transferable agent identity, metadata, endpoint, active state, and capabilities
- receipt-derived on-chain reputation with one contribution per Release 1 receipt
- AES-256-GCM encrypted Walrus upload/download with integrity commitments
- x402 challenge binding, protected-resource gating, expiry, and replay rejection
- Cloudflare Worker Free deployment with scheduled and authenticated manual indexing
- Supabase Free replayable projections, private operational tables, RLS, and public read views
- SDK clients for identity, reputation, storage, and x402
- production acceptance covering operator rotation, reputation, Walrus, x402, and indexing
- public looping demo: `https://pharos-x402-escrow-demo.pages.dev`

The public demo reads the Release 2 health, agent, and reputation projections,
then continuously narrates identity, x402, escrow, Walrus, settlement, and
reputation. Viewers can select Happy Path, Security / Rejection, Recovery /
Degraded, or Auto Rotate. Non-happy paths are explicitly labeled as scenario
simulations while retaining current public Release 2 metrics. The automatic
loop does not connect a wallet, sign transactions, or spend testnet gas.

Release 2 is deployed beside immutable Release 1 contracts. The deployer wallet
is the initial owner and recorder; ownership should be transferred to a
multisig before production use.

## Atlantic Release 3A

Status: deployed, accepted, indexed, and publicly demonstrated.

Deployment evidence:

- Deployment manifest: `deployments/atlantic-release3a.json`
- Acceptance report: `deployments/atlantic-release3a-acceptance.json`
- Deployment block: `24234817`
- JobManager: `0x70749FD21FE101C63d276FCf1D3ffC0141Cc5383`
- MultisigDispute: `0x628668751b7CDD577770Ff61db0826D491B09051`
- Public deployment record: `docs/deployment/release3a-atlantic.md`

Implemented and verified:

- party-authorized dispute opening with bounded challenge and resolution windows
- Walrus claim and evidence commitments with append-only evidence events
- one-ruling multisig dispute module with bounded payment and bond BPS
- exact ruled settlement, bond slashing, fees, and permissionless timeout refunds
- extended terminal receipts and dispute conservation/finalization invariants
- typed SDK dispute reads and writes
- Supabase dispute, evidence, and ruling projections
- gateway dispute list and detail endpoints
- safe deployment, checker, and four-scenario acceptance tooling
- public demo support for worker win, client win, split ruling, and timeout scenarios
- four public acceptance receipts: worker win, client win, 60/40 split, and timeout
- separate replayable Release 2 and Release 3A indexer checkpoints
- populated public dispute list and detail endpoints
- public Pages demo bound to the canonical indexed acceptance scenarios

The acceptance verifier reconciles every token movement, verifies transaction
targets and receipt commitments, and confirms zero final vault liability.

## Future Protocol Work

- module registry, governance allowlist, and module deprecation
- open offers and competitive assignment
- optimistic and external-chain verification modules
- autonomous client and worker agents
- public-beta monitoring, incident response, multisig, and external audit

Public deployment data is stored in `deployments/atlantic.json` and
`deployments/atlantic-release2.json`, and `deployments/atlantic-release3a.json`.
Never add a private key or service secret to a manifest or commit a local `.env`.
