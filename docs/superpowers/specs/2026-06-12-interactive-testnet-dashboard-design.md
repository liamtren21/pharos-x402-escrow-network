# Interactive Pharos Atlantic Testnet Dashboard Design

## Goal

Deliver a browser-based direct-hire audit demo that executes the real Pharos x402 Escrow
protocol on Pharos Atlantic Testnet. A MetaMask wallet acts as the client. One server-side service
wallet acts as worker, relayer, and treasury.

## Scope

The first dashboard supports one complete happy path:

`Create -> Assign -> Fund -> Worker Accept -> Start -> Submit -> Verify -> Settle -> Receipt`

Refund and dispute user interfaces are out of scope. The underlying contracts retain their
existing lifecycle behavior.

## Architecture

### Web Dashboard

Build a React and Vite application under `apps/web`.

The dashboard connects MetaMask to Pharos Atlantic Testnet and lets the connected account:

- sign the EIP-712 create-job intent;
- approve the deployed demo token;
- create and assign a direct-hire audit job;
- fund escrow;
- accept the verified result and settle.

The browser never receives the service-wallet private key.

### Service Wallet API

Build a small Node HTTP service under `apps/service`.

The service wallet acts as worker, relayer, and treasury. It exposes narrowly scoped endpoints
for:

- relaying the signed create-job intent;
- accepting assignment and locking the worker bond;
- starting work;
- submitting the configured demo result;
- verifying the submitted result.

The service validates request chain, configured contract addresses, job state, and expected worker
before sending transactions. The private key is loaded only from the service process environment.

### Contracts And Deployment

Extend the existing Hardhat configuration with Pharos Atlantic:

- RPC URL: `https://atlantic.dplabs-internal.com/`
- chain ID: `688689`
- deployer key from local environment

Deploy the existing `ProtocolCore` Ignition module with the service wallet configured as worker and
treasury. Persist deployed addresses in a generated deployment manifest consumed by the web and
service applications.

## Dashboard Layout

Use a single-page transaction workspace:

- Header: product name, Atlantic network status, MetaMask connect control.
- Left rail: audit job terms form, balances, and create/assign/fund client actions.
- Main workspace: seven-step on-chain lifecycle timeline.
- Right rail: deployed contract addresses, service-wallet status, and transaction links.
- Receipt section: terminal state, payment, fee, bonds, result hash, evidence hash, and independent
  receipt-hash verification.

The visual direction is dark navy with electric cyan and blue accents, restrained surfaces, clear
transaction status, and high readability. The interface prioritizes the live protocol workflow
over marketing content.

## Data Flow

1. MetaMask connects and switches to Atlantic Testnet.
2. The dashboard loads deployment addresses and on-chain balances.
3. The client fills direct-hire audit terms and signs the create-job EIP-712 intent.
4. The service relays creation and returns the emitted job ID.
5. The client assigns the configured service worker, approves token spending, and funds escrow.
6. The service accepts, starts, submits the configured result hash, and verifies it.
7. The client accepts the result.
8. The dashboard reads and independently verifies the deterministic receipt hash.

## Security Boundaries

- Never expose or log the service-wallet private key.
- Never embed private keys in Vite environment variables or browser bundles.
- Restrict service endpoints to the configured Atlantic chain and deployed JobManager.
- Validate job state and configured service worker before each service action.
- Use existing EIP-712 nonce/deadline protections for relayed creation.
- Require explicit MetaMask confirmations for all client transactions.
- Treat the demo token, static verifier, and designated dispute module as testnet-only components.

## Error Handling

- Detect missing MetaMask and wrong network with actionable UI prompts.
- Show rejected wallet signatures and reverted transactions per timeline step.
- Keep transaction hashes visible after failures.
- Disable actions whose required on-chain state has not been reached.
- Report missing service configuration without exposing secret values.

## Verification

- Unit-test manifest parsing and service request validation.
- Browser integration test the dashboard using mocked wallet/service boundaries.
- Run an Atlantic smoke script after deployment to validate contract code and configured roles.
- Manually execute the complete MetaMask-client and service-wallet flow on Atlantic.
- Verify final balances and receipt hash from independent reads.

## Deployment Requirements

The operator must provide a local `.env` containing a service/deployer private key funded with test
PHRS. The dashboard and service can be deployed only after the Atlantic contract deployment
manifest exists.
