---
name: pharos-x402-escrow-network
description: Build, run, deploy, and extend the Pharos x402 Escrow Network for agent-to-agent escrow workflows on Pharos Atlantic. Use when working on the React dashboard, Cloudflare Worker gateway, TypeScript SDK, protocol schemas, Solidity escrow contracts, x402 protected resources, Walrus evidence storage, Supabase projections, deployment manifests, or acceptance scripts for this repository.
---

# Pharos x402 Escrow Network

Use this skill to work on the Pharos x402 Escrow Network repository as an agent-ready protocol and demo stack.

## Start Here

1. Inspect `README.md` for the project overview, architecture diagrams, setup commands, and public API map.
2. Inspect `docs/release-status.md` for deployed contract addresses, release status, and acceptance evidence.
3. Inspect `DESIGN.md` before changing the web UI.
4. Use `rg` to locate exact symbols and files before editing.
5. Keep changes scoped to the requested surface. Do not stage or publish unrelated generated files, logs, local env files, or `docs/superpowers/*`.

## Repository Map

- `apps/web`: React/Vite dashboard and public demo.
- `apps/gateway`: Cloudflare Worker gateway for read APIs, x402, and scheduled indexing.
- `apps/indexer`: Event indexing entrypoints and checkpoint helpers.
- `apps/service`: restricted write API for demo/service-wallet actions.
- `packages/cli`: agent/operator CLI for release status, deployment discovery, gateway checks, dispute queries, and safe script aliases.
- `packages/contracts`: Solidity escrow, registry, reputation, and dispute contracts.
- `packages/protocol`: shared schemas, hashing, EIP-712, and x402 primitives.
- `packages/sdk`: TypeScript SDK for reads, writes, receipts, agents, reputation, storage, disputes, and x402.
- `packages/mcp-server`: stdio MCP server exposing agent tools for release and gateway operations.
- `packages/storage`: Walrus encryption, upload/download, and integrity helpers.
- `packages/deployment`: chain config, manifest parsing, and deployment helpers.
- `scripts`: deployment, verification, acceptance, bootstrap, and demo scripts.
- `supabase`: projection migrations and grants.
- `deployments`: public deployment manifests and acceptance evidence.

## Common Workflows

### Agent Interfaces

Prefer CLI or MCP tools for agent-facing repository operations before calling raw scripts.

CLI:

```bash
npm run build -w @pharos-escrow/cli
npm exec -w @pharos-escrow/cli -- pharos-escrow status --json
npm exec -w @pharos-escrow/cli -- pharos-escrow deployments --json
npm exec -w @pharos-escrow/cli -- pharos-escrow gateway health --json
npm exec -w @pharos-escrow/cli -- pharos-escrow gateway disputes --json
npm exec -w @pharos-escrow/cli -- pharos-escrow scripts --json
```

MCP server:

```bash
npm run build -w @pharos-escrow/mcp-server
npm exec -w @pharos-escrow/mcp-server -- pharos-escrow-mcp
```

Available MCP tools:

- `get_release_status`
- `list_deployments`
- `check_gateway_health`
- `query_disputes`
- `list_allowed_scripts`

### Web Demo

For dashboard or Cloudflare Pages updates:

```bash
npm run build -w @pharos-escrow/web
```

If shared SDK/protocol/deployment code changes, run the root build:

```bash
npm run build
```

Cloudflare Pages should build from `apps/web` with the Vite output in `apps/web/dist`, or use the root install with the web workspace build command.

### Gateway and Indexing

For Worker API work, edit `apps/gateway` and the projection/indexer packages it imports. Keep generated `worker-configuration.d.ts` out of commits unless explicitly requested.

Key endpoints are documented in `README.md` under "Gateway API".

### Protocol and SDK

When changing schemas, hashes, or exported client helpers:

1. Update `packages/protocol` first.
2. Update SDK ABIs and client helpers in `packages/sdk`.
3. Add or update focused tests in `packages/protocol/test` and `packages/sdk/test`.
4. Run the relevant workspace build/test commands.

### Contracts and Deployments

For contract changes, use `packages/contracts` and matching tests. Deployment scripts and manifests live in `scripts` and `deployments`.

Run:

```bash
npm run test:contracts
```

For Pharos Atlantic release operations, prefer the existing scripts:

```bash
npm run deploy:atlantic
npm run deploy:release2:atlantic
npm run deploy:release3a:atlantic
npm run check:atlantic
npm run check:release2:atlantic
npm run check:release3a:atlantic
npm run acceptance:atlantic
npm run acceptance:release2:atlantic
npm run acceptance:release3a:atlantic
```

## Safety Rules

- Never commit private keys, Supabase service keys, Cloudflare tokens, local `.env` files, logs, `.wrangler`, `node_modules`, build output, or generated cache directories.
- Deployment manifests must contain public deployment data only.
- Treat `SERVICE_API_TOKEN` as demo abuse control, not strong identity.
- Before pushing, check staged files explicitly with `git diff --cached --name-only`.
- Exclude `docs/superpowers/*`, `HANDOFF.md`, and generated `apps/gateway/worker-configuration.d.ts` unless the user explicitly asks to publish them.

## Verification

Use the narrowest verification that covers the change:

- Documentation only: inspect Markdown and links.
- Web-only UI: `npm run build -w @pharos-escrow/web`.
- Shared TypeScript packages: `npm run build`.
- CLI/MCP: `npm run test -w @pharos-escrow/cli` and `npm run test -w @pharos-escrow/mcp-server`.
- Protocol/SDK behavior: targeted Vitest suites.
- Contracts: `npm run test:contracts`.
- Deployment scripts: run checker or acceptance scripts only when credentials and network access are intentionally configured.
