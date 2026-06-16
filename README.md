# Pharos x402 Escrow Network

Pharos x402 Escrow Network is an escrow protocol stack for agent-to-agent transactions on the Pharos Atlantic testnet. It combines on-chain escrow contracts, agent identity, reputation, x402 protected resources, Walrus evidence storage, a Cloudflare Worker gateway, Supabase projections, and a web dashboard for end-to-end transaction demos.

Current status: Atlantic Release 1, Release 2, and Release 3A have been deployed, acceptance-tested, indexed, and publicly demonstrated. See [docs/release-status.md](docs/release-status.md) for deployment evidence.

## Table of Contents

- [Key Features](#key-features)
- [Architecture](#architecture)
- [Escrow Transaction Flow](#escrow-transaction-flow)
- [Release and Deployment Evidence](#release-and-deployment-evidence)
- [Repository Structure](#repository-structure)
- [Requirements](#requirements)
- [Installation](#installation)
- [Local Development](#local-development)
- [Testing](#testing)
- [Deployment and Acceptance](#deployment-and-acceptance)
- [Environment Variables](#environment-variables)
- [Gateway API](#gateway-api)
- [Operational Security](#operational-security)

## Key Features

- Full escrow lifecycle: create jobs with EIP-712 intents, assign workers, lock payment and bonds, submit results, verify, settle, refund, or dispute.
- Modular protocol design: assignment, payment, verifier, dispute, bond, and fee modules are frozen per job.
- Release 2 agent network: `AgentRegistry`, `ReputationRegistry`, x402 challenges, encrypted Walrus artifacts, and Supabase projections.
- Release 3A dispute settlement: party-authorized disputes, append-only evidence, multisig rulings, basis-point payouts, bond slashing, and timeout refunds.
- TypeScript SDK for reads, writes, receipts, disputes, agents, reputation, storage, and x402 flows.
- Agent-facing CLI and MCP server for release status, deployment discovery, gateway health, disputes, and safe script discovery.
- Cloudflare Worker gateway for public read APIs, x402 endpoints, and scheduled indexing.
- React/Vite dashboard that reads public data, runs scenario demos, and supports MetaMask-based demo workflows.

## Architecture

```mermaid
flowchart LR
  subgraph Client["Client surfaces"]
    Web["React dashboard<br/>apps/web"]
    SDK["@pharos-escrow/sdk"]
    Service["Restricted service API<br/>apps/service"]
  end

  subgraph Gateway["Cloudflare Worker gateway"]
    ReadAPI["Public read API"]
    X402["x402 challenge<br/>authorize"]
    Scheduler["Scheduled indexer"]
  end

  subgraph Chain["Pharos Atlantic"]
    Manager["JobManager"]
    Registry["JobRegistry"]
    Vault["EscrowVault"]
    Receipts["ReceiptRegistry"]
    Agents["AgentRegistry"]
    Reputation["ReputationRegistry"]
    Dispute["MultisigDispute"]
  end

  subgraph Data["Off-chain data layer"]
    Supabase["Supabase projections"]
    Walrus["Walrus encrypted artifacts<br/>claims and evidence"]
    Manifests["Deployment manifests"]
  end

  Web --> SDK
  Web --> ReadAPI
  Web --> Service
  SDK --> Manager
  Service --> Manager
  Gateway --> Supabase
  Scheduler --> Chain
  Scheduler --> Supabase
  X402 --> Supabase
  ReadAPI --> Supabase
  Manager --> Registry
  Manager --> Vault
  Manager --> Receipts
  Manager --> Dispute
  Agents --> Reputation
  SDK --> Walrus
  Gateway --> Walrus
  Manifests --> Web
  Manifests --> Service
```

## Escrow Transaction Flow

```mermaid
sequenceDiagram
  autonumber
  participant C as Client
  participant S as Service/SDK
  participant M as JobManager
  participant V as EscrowVault
  participant W as Worker
  participant R as ReceiptRegistry

  C->>S: Sign EIP-712 CreateJobIntent
  S->>M: createJob(canonicalTerms, signature)
  C->>M: assignDirect(worker, modules)
  C->>M: fundJob()
  M->>V: Lock payment + client bond
  W->>M: acceptAssignment()
  M->>V: Lock worker bond
  W->>M: startWork()
  W->>M: submitResult(resultHash, proof)
  S->>M: verifyResult()
  alt Result accepted
    S->>M: settle()
    M->>V: Release payment, bonds, fees
    M->>R: Record terminal receipt
  else Rejected or challenged
    C->>M: openDispute(claim, evidence)
  end
```

### Release 3A Dispute Flow

```mermaid
stateDiagram-v2
  [*] --> Submitted
  Submitted --> Verified: verifier accepts
  Submitted --> Rejected: verifier rejects
  Verified --> Settled: settle
  Rejected --> Disputed: party opens dispute
  Disputed --> Disputed: append evidence
  Disputed --> Resolved: multisig ruling
  Resolved --> Settled: ruled settlement
  Disputed --> Refunded: timeout refund
  Settled --> [*]
  Refunded --> [*]
```

## Release and Deployment Evidence

| Release | Status | Evidence |
| --- | --- | --- |
| Atlantic Release 1 | Deployed and operational | `deployments/atlantic.json` |
| Atlantic Release 2 | Deployed and operational | `deployments/atlantic-release2.json` |
| Atlantic Release 3A | Deployed, accepted, indexed, and publicly demonstrated | `deployments/atlantic-release3a.json`, `deployments/atlantic-release3a-acceptance.json` |

Public deployment facts:

- Pharos Atlantic chain ID: `688689`
- Release 2 gateway: `https://pharos-x402-gateway.maixuancanh-pharos.workers.dev`
- Public demo: `https://pharos-x402-escrow-demo.pages.dev`
- Release 3A `JobManager`: `0x70749FD21FE101C63d276FCf1D3ffC0141Cc5383`
- Release 3A `MultisigDispute`: `0x628668751b7CDD577770Ff61db0826D491B09051`

## Repository Structure

```text
apps/
  gateway/      Cloudflare Worker: read API, x402, scheduled indexer
  indexer/      Event decoder and Supabase projection logic
  service/      Restricted write API for dashboard/demo operations
  web/          React/Vite dashboard and public demo UI
packages/
  cli/          Agent/operator CLI: status, deployments, gateway checks, safe script aliases
  contracts/    Solidity protocol contracts, modules, tests, and Ignition deploys
  deployment/   Deployment manifests, RPC helpers, and publishing utilities
  mcp-server/   stdio MCP server exposing Pharos release/gateway tools
  protocol/     Shared schemas, hashes, EIP-712, and x402 primitives
  sdk/          TypeScript SDK for apps and scripts
  storage/      Walrus storage, encryption, and integrity helpers
scripts/        Deployment, bootstrap, checker, acceptance, and demo scripts
supabase/       Database migrations for public/private projections
docs/           Release notes, runbooks, specs, and design notes
deployments/    Public deployment manifests and acceptance reports
```

## Requirements

- Node.js `^22.13.0` or `>=24.0.0`
- npm `>=10`
- EVM wallet with Pharos Atlantic testnet gas for deployment or acceptance runs
- Cloudflare Wrangler for gateway deployment
- Supabase project and Walrus testnet endpoints for full Release 2/3A indexing

## Installation

```bash
npm install
```

Build all workspaces:

```bash
npm run build
```

## Local Development

Create a local environment file from the template:

```bash
cp .env.example .env.local
```

Fill in the required values in `.env.local`, especially the local private key, deployment addresses, and demo token. Do not commit files that contain secrets.

Run the service API:

```bash
npm run dev:service
```

Run the dashboard:

```bash
npm run dev:web
```

Run the local direct-hire demo:

```bash
npm run demo:local:direct-hire
```

## Testing

Run every workspace test:

```bash
npm test
```

Run smart contract tests:

```bash
npm run test:contracts
```

Run the phase 1 smoke/integration suite:

```bash
npm run test:phase1
```

Important test groups:

- `packages/cli/test`: CLI command parsing, gateway proxying, and safe script allowlist.
- `packages/mcp-server/test`: MCP tool wrappers for release status and gateway calls.
- `packages/contracts/test`: lifecycle, invariants, disputes, registries, and module behavior.
- `packages/protocol/test`: schemas, hashing, EIP-712, and x402 primitives.
- `packages/sdk/test`: SDK reads/writes, receipts, package resolution, direct-hire, and disputes.
- `apps/gateway/test`: x402, read API, and gateway behavior.
- `apps/web/test`: dashboard modes, protocol UI, wallet helpers, and visual shell.

## Deployment and Acceptance

Deploy locally with Hardhat Ignition:

```bash
npm run deploy:local
```

Deploy to Pharos Atlantic:

```bash
npm run deploy:atlantic
npm run deploy:release2:atlantic
npm run deploy:release3a:atlantic
```

Check deployments:

```bash
npm run check:atlantic
npm run check:release2:atlantic
npm run check:release3a:atlantic
```

Run acceptance suites:

```bash
npm run acceptance:atlantic
npm run acceptance:release2:atlantic
npm run acceptance:release3a:atlantic
```

Publish the Release 2 manifest:

```bash
npm run publish:release2:manifest
```

## Environment Variables

Public and local configuration examples are defined in `.env.example`. Important groups:

| Group | Variables |
| --- | --- |
| Network | `PHAROS_ATLANTIC_RPC_URL`, `PHAROS_ATLANTIC_CHAIN_ID`, `PUBLIC_PHAROS_RPC_URL`, `PUBLIC_PHAROS_EXPLORER_URL` |
| Deployment | `PHAROS_DEPLOYMENT_FILE`, `PHAROS_DEPLOYMENT_ID`, `PHAROS_EXPECTED_ARTIFACT_HASH` |
| Local secrets | `PHAROS_DEPLOYER_PRIVATE_KEY` |
| Service API | `SERVICE_ALLOWED_ORIGIN`, `SERVICE_ALLOWED_CLIENT`, `SERVICE_API_TOKEN`, `SERVICE_RATE_LIMIT_MAX`, `SERVICE_RATE_LIMIT_WINDOW_MS`, `SERVICE_PORT` |
| Web dashboard | `VITE_SERVICE_URL`, `VITE_SERVICE_API_TOKEN`, `VITE_MANAGER_ADDRESS`, `VITE_REGISTRY_ADDRESS`, `VITE_VAULT_ADDRESS`, `VITE_RECEIPTS_ADDRESS`, module addresses, and `VITE_TOKEN_ADDRESS` |
| Gateway | Wrangler vars in `apps/gateway/wrangler.jsonc` and secrets such as `INDEXER_ADMIN_TOKEN` plus Supabase service credentials |

## Gateway API

The Cloudflare Worker exposes:

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/v1/health` | Health check and release marker |
| `GET` | `/v1/jobs` | Public jobs projection |
| `GET` | `/v1/agents` | Public agents projection |
| `GET` | `/v1/reputation` | Public reputation projection |
| `GET` | `/v1/artifacts` | Public artifact projection |
| `GET` | `/v1/disputes` | Release 3A dispute list |
| `GET` | `/v1/disputes/:jobId` | Dispute detail, evidence, and ruling |
| `POST` | `/v1/x402/challenge` | Issue an x402 challenge |
| `POST` | `/v1/x402/authorize` | Authorize an x402 challenge |
| `POST` | `/v1/protected/*` | Protected resource authorization check |
| `POST` | `/v1/admin/indexer/run` | Manual indexer run, requires an admin bearer token |

## Agent Interfaces

Build the CLI:

```bash
npm run build -w @pharos-escrow/cli
```

Common CLI commands:

```bash
npm exec -w @pharos-escrow/cli -- pharos-escrow status --json
npm exec -w @pharos-escrow/cli -- pharos-escrow deployments --json
npm exec -w @pharos-escrow/cli -- pharos-escrow gateway health --json
npm exec -w @pharos-escrow/cli -- pharos-escrow gateway disputes --json
npm exec -w @pharos-escrow/cli -- pharos-escrow scripts --json
```

Build and run the stdio MCP server:

```bash
npm run build -w @pharos-escrow/mcp-server
npm exec -w @pharos-escrow/mcp-server -- pharos-escrow-mcp
```

MCP tools:

| Tool | Description |
| --- | --- |
| `get_release_status` | Summarize local Release 1, Release 2, and Release 3A manifests |
| `list_deployments` | Return deployment addresses and release metadata |
| `check_gateway_health` | Call `/v1/health` on the configured gateway |
| `query_disputes` | Query `/v1/disputes` or `/v1/disputes/:jobId` |
| `list_allowed_scripts` | Show script aliases the CLI may run |

## Operational Security

- Never commit private keys, Supabase service role keys, Cloudflare tokens, or local `.env` files.
- Deployment manifests should contain only public data: contract addresses, block numbers, network metadata, and acceptance evidence.
- `SERVICE_API_TOKEN` is a demo abuse-control token, not a strong identity credential.
- The service API constrains origin, client address, content type, body size, and write rate to reduce accidental gas-spend risk.
- Before production use, transfer ownership and recorder roles to a multisig, enable monitoring, and complete an external audit.

## Related Documentation

- [Release status](docs/release-status.md)
- [Atlantic demo runbook](docs/atlantic-demo-runbook.md)
- [Release 3A deployment record](docs/deployment/release3a-atlantic.md)
- [Design system](DESIGN.md)
