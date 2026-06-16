# Pharos Atlantic Demo Runbook

## Deployment

Public deployment data is stored in `deployments/atlantic.json`. Never add a
private key to that manifest or commit a local `.env`.

Required local environment:

```env
PHAROS_ATLANTIC_RPC_URL=https://atlantic.dplabs-internal.com
# Use an absolute path when starting the service through an npm workspace.
PHAROS_DEPLOYMENT_FILE=D:\pharos-x402-escrow-network\deployments\atlantic.json
PHAROS_EXPECTED_ARTIFACT_HASH=0x1111111111111111111111111111111111111111111111111111111111111111
PHAROS_DEPLOYER_PRIVATE_KEY=0xDEDICATED_TESTNET_KEY
SERVICE_ALLOWED_CLIENT=0xCLIENT_ADDRESS
```

## Verify And Bootstrap

```bash
npm run check:atlantic
npm run bootstrap:atlantic
```

`bootstrap:atlantic` mints the test-only ERC-20 to the service wallet and
configured client, then approves the escrow vault for worker-bond deposits.

## Execute Acceptance Scenario

```bash
npm run acceptance:atlantic
```

The acceptance runner uses the dedicated service wallet as client, worker,
relayer, and treasury for a deterministic operational smoke test. It creates,
assigns, funds, accepts, starts, submits, verifies, and settles one real
Atlantic job. The output records transaction hashes and verifies the terminal
receipt hash.

## Start Local Dashboard

Populate the public `VITE_*` values from `deployments/atlantic.json`, then run:

```bash
npm run dev:service
npm run dev:web
```

The browser client must use the address configured in `SERVICE_ALLOWED_CLIENT`.

Current local endpoints:

```text
Dashboard: http://localhost:5174
Service health: http://localhost:8787/health
```

## Public Web Demo

```text
Live demo: https://pharos-x402-escrow-demo.pages.dev
Cloudflare Pages project: pharos-x402-escrow-demo
```

The default `Live Demo` mode loops through the complete Release 2 protocol and
refreshes public gateway/indexer projections at the start of each loop. It is
read-only and gas-free. `Interactive` mode exposes the wallet-driven Release 1
workspace separately and never receives a private key from the site.

The scenario selector provides:

- `Happy Path`: successful end-to-end protocol narration.
- `Security / Rejection`: simulated rejection and protection branches.
- `Recovery / Degraded`: simulated dependency degradation and retry behavior.
- `Auto Rotate`: advances through all scenarios after each complete loop.

Security and recovery branches are visibly marked as scenario simulations.
They do not submit transactions or alter the public Release 2 projections.

## Release 2 Full Protocol

Release 2 extends the immutable Release 1 direct-hire slice with encrypted
Walrus artifacts, on-chain identity and receipt-derived reputation, x402
negotiation, and a replayable Supabase indexer.

```bash
npm run check:release2:atlantic
npm run acceptance:release2:atlantic
```

Public Release 2 endpoints:

```text
Health: https://pharos-x402-gateway.maixuancanh-pharos.workers.dev/v1/health
Agents: https://pharos-x402-gateway.maixuancanh-pharos.workers.dev/v1/agents
Reputation: https://pharos-x402-gateway.maixuancanh-pharos.workers.dev/v1/reputation
```
