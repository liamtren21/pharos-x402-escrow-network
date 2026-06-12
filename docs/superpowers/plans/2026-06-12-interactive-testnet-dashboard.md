# Interactive Pharos Atlantic Dashboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build and deploy a browser dashboard where a MetaMask client completes the real direct-hire escrow happy path on Pharos Atlantic while one private service wallet performs worker, relayer, and treasury actions.

**Architecture:** Add a shared deployment/config package, a narrowly scoped Node service API, and a React/Vite dashboard. The service is the only process that reads the service-wallet private key. Contracts deploy through Hardhat Ignition to Atlantic and publish a sanitized manifest consumed by both applications.

**Tech Stack:** Solidity 0.8.28, Hardhat 3, Ignition, viem, TypeScript, Node HTTP, React 19, Vite 8, Vitest, MetaMask EIP-1193

---

### Task 1: Configure Atlantic Deployment And Sanitized Manifest

**Files:**
- Modify: `.gitignore`
- Modify: `.env.example`
- Modify: `packages/contracts/hardhat.config.ts`
- Modify: `packages/contracts/ignition/modules/ProtocolCore.ts`
- Create: `packages/deployment/package.json`
- Create: `packages/deployment/tsconfig.json`
- Create: `packages/deployment/src/atlantic.ts`
- Create: `packages/deployment/src/manifest.ts`
- Create: `packages/deployment/src/index.ts`
- Create: `packages/deployment/test/manifest.test.ts`
- Create: `scripts/deploy-atlantic.ts`
- Create: `scripts/check-atlantic.ts`
- Modify: `package.json`

- [ ] **Step 1: Write failing manifest tests**

Assert:

- chain ID must equal `688689`;
- all required contract addresses are present and valid;
- no property name contains `private`, `secret`, or `key`;
- the service wallet address may be published, but its private key may not;
- the deployment file round-trips as JSON.

Run:

```powershell
npm run test -w @pharos-escrow/deployment
```

Expected: FAIL because the deployment package does not exist.

- [ ] **Step 2: Implement Atlantic configuration**

Define:

```ts
export const pharosAtlantic = {
  id: 688689,
  name: "Pharos Atlantic",
  nativeCurrency: { name: "Pharos", symbol: "PHRS", decimals: 18 },
  rpcUrls: { default: { http: ["https://atlantic.dplabs-internal.com/"] } },
  blockExplorers: {
    default: { name: "PharosScan", url: "https://atlantic.pharosscan.xyz" },
  },
} as const;
```

Add Hardhat network `pharosAtlantic` using `PHAROS_RPC_URL` and `PHAROS_SERVICE_PRIVATE_KEY`.

- [ ] **Step 3: Implement deployment and smoke scripts**

`scripts/deploy-atlantic.ts` must:

1. derive the service-wallet address from `PHAROS_SERVICE_PRIVATE_KEY`;
2. use it as treasury and direct-hire worker;
3. deploy `ProtocolCore` to Atlantic;
4. read child Registry/Vault/ReceiptRegistry addresses from JobManager;
5. write only public addresses and chain metadata to `deployments/atlantic.json`.

`scripts/check-atlantic.ts` must verify chain ID, contract bytecode, JobManager child addresses, module types/versions, and service-wallet balance.

- [ ] **Step 4: Run deployment package tests and local dry run**

Run:

```powershell
npm run test -w @pharos-escrow/deployment
npm run build -w @pharos-escrow/deployment
npm run deploy:local
```

Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add .gitignore .env.example package.json packages/contracts packages/deployment scripts
git commit -m "feat: configure Atlantic deployment manifest"
```

### Task 2: Implement The Service Wallet API

**Files:**
- Create: `apps/service/package.json`
- Create: `apps/service/tsconfig.json`
- Create: `apps/service/src/config.ts`
- Create: `apps/service/src/validation.ts`
- Create: `apps/service/src/actions.ts`
- Create: `apps/service/src/server.ts`
- Create: `apps/service/src/index.ts`
- Create: `apps/service/test/config.test.ts`
- Create: `apps/service/test/validation.test.ts`
- Modify: `package.json`

- [ ] **Step 1: Write failing configuration and validation tests**

Test:

- startup rejects a missing private key or manifest;
- startup rejects a private key whose derived address differs from manifest service wallet;
- every request rejects a wrong chain ID, wrong JobManager, malformed job ID, or unsupported action;
- actions reject a job whose frozen worker is not the configured service wallet;
- health response exposes addresses and balance, never environment secrets.

Run:

```powershell
npm run test -w @pharos-escrow/service
```

Expected: FAIL because service modules do not exist.

- [ ] **Step 2: Implement service configuration**

Load:

```text
PHAROS_RPC_URL
PHAROS_SERVICE_PRIVATE_KEY
PHAROS_DEPLOYMENT_FILE
SERVICE_PORT
```

Construct one viem wallet client and one public client for Atlantic. Never serialize or log the private key.

- [ ] **Step 3: Implement narrowly scoped actions**

Expose:

```text
GET  /health
POST /jobs/create
POST /jobs/:jobId/accept
POST /jobs/:jobId/start
POST /jobs/:jobId/submit
POST /jobs/:jobId/verify
```

`create` accepts canonical terms plus the client signature and relays it. Worker actions validate current on-chain state and configured worker before writing.

- [ ] **Step 4: Implement server error contract**

Return:

```json
{
  "ok": false,
  "code": "INVALID_JOB_STATE",
  "message": "Job must be Funded before worker acceptance"
}
```

Never return raw environment values or private key material.

- [ ] **Step 5: Run service tests and commit**

Run:

```powershell
npm run test -w @pharos-escrow/service
npm run build -w @pharos-escrow/service
```

Expected: PASS.

Commit:

```powershell
git add apps/service package.json package-lock.json
git commit -m "feat: add Atlantic service wallet API"
```

### Task 3: Build The Interactive Testnet Dashboard

**Files:**
- Create: `apps/web/package.json`
- Create: `apps/web/tsconfig.json`
- Create: `apps/web/vite.config.ts`
- Create: `apps/web/index.html`
- Create: `apps/web/src/main.tsx`
- Create: `apps/web/src/App.tsx`
- Create: `apps/web/src/styles.css`
- Create: `apps/web/src/config.ts`
- Create: `apps/web/src/wallet.ts`
- Create: `apps/web/src/api.ts`
- Create: `apps/web/src/protocol.ts`
- Create: `apps/web/src/components/Header.tsx`
- Create: `apps/web/src/components/JobForm.tsx`
- Create: `apps/web/src/components/LifecycleTimeline.tsx`
- Create: `apps/web/src/components/NetworkRail.tsx`
- Create: `apps/web/src/components/ReceiptPanel.tsx`
- Create: `apps/web/test/protocol.test.ts`
- Create: `apps/web/test/api.test.ts`
- Modify: `package.json`

- [ ] **Step 1: Write failing browser-boundary tests**

Test:

- wallet helper requests Atlantic chain and adds it when absent;
- create intent uses the connected account and current manager nonce;
- client actions are disabled until their prerequisite state;
- service API errors map to visible timeline errors;
- receipt verification compares on-chain hash against the locally computed hash.

Run:

```powershell
npm run test -w @pharos-escrow/web
```

Expected: FAIL because the dashboard does not exist.

- [ ] **Step 2: Implement wallet and protocol adapters**

Use `window.ethereum` with viem custom transport. The browser may call only:

- client EIP-712 signing;
- token approval;
- `assignDirect`;
- `fundJob`;
- `acceptResult`;
- read-only contract calls.

All worker/relayer writes must call the service API.

- [ ] **Step 3: Implement the transaction workspace**

Build:

- Atlantic network header and MetaMask connector;
- audit terms form with sensible demo defaults;
- lifecycle timeline with pending, active, confirmed, and failed states;
- balance/address rail with explorer links;
- independently verified settlement receipt panel.

Use dark navy surfaces, electric cyan/blue accents, readable typography, explicit focus states, and responsive stacking below `900px`.

- [ ] **Step 4: Run dashboard tests, build, and browser QA**

Run:

```powershell
npm run test -w @pharos-escrow/web
npm run build -w @pharos-escrow/web
npm run dev -w @pharos-escrow/web
```

Verify desktop and mobile layouts, MetaMask missing state, wrong-network state, happy-path action enablement, and receipt rendering.

- [ ] **Step 5: Commit**

```powershell
git add apps/web package.json package-lock.json
git commit -m "feat: add interactive Atlantic escrow dashboard"
```

### Task 4: Deploy To Atlantic And Run The Real Happy Path

**Files:**
- Create: `deployments/atlantic.json`
- Create: `docs/atlantic-demo-runbook.md`
- Modify: `.env.example`
- Modify: `package.json`

- [ ] **Step 1: Validate operator environment**

Confirm:

- `.env` contains `PHAROS_SERVICE_PRIVATE_KEY`;
- derived service address has test PHRS;
- RPC returns chain ID `688689`;
- `.env` is ignored by Git.

Run:

```powershell
npm run check:atlantic:predeploy
```

Expected: PASS before deployment. Stop without exposing the private key if balance is insufficient.

- [ ] **Step 2: Deploy and verify contracts**

Run:

```powershell
npm run deploy:atlantic
npm run check:atlantic
```

Expected: deployment manifest written and every configured address has code.

- [ ] **Step 3: Start service and dashboard**

Run:

```powershell
npm run dev:service
npm run dev:web
```

Open the dashboard, connect MetaMask, and switch to Atlantic.

- [ ] **Step 4: Execute the real testnet direct-hire flow**

Complete:

1. client signs create intent;
2. service relays creation;
3. client assigns service worker;
4. client approves and funds escrow;
5. service accepts, starts, submits, and verifies;
6. client accepts result;
7. dashboard verifies receipt hash and reconciles balances.

Record job ID and transaction hashes in `docs/atlantic-demo-runbook.md`.

- [ ] **Step 5: Run full verification and commit**

Run:

```powershell
npm test
npm run build
npm run check:atlantic
git diff --check
git status --short
```

Expected: all tests/build/checks pass and no secrets appear in Git.

Commit:

```powershell
git add .env.example package.json deployments/atlantic.json docs/atlantic-demo-runbook.md
git commit -m "feat: deploy interactive escrow demo to Atlantic"
git tag release-1-atlantic-dashboard
```

### Task 5: Final Security And Browser Review

**Files:**
- Review: `apps/service/src/**`
- Review: `apps/web/src/**`
- Review: `deployments/atlantic.json`
- Review: `.env.example`
- Review: Git history and tracked files

- [ ] **Step 1: Scan secret boundaries**

Run:

```powershell
git grep -n -E "PRIVATE_KEY|0x[0-9a-fA-F]{64}" -- . ':!package-lock.json'
git check-ignore .env
```

Expected: no private key values are tracked; `.env` is ignored.

- [ ] **Step 2: Review service authorization and request validation**

Confirm every write action is restricted to the configured chain, manager, service worker, and valid lifecycle state.

- [ ] **Step 3: Verify the browser workflow**

Check desktop/mobile rendering, wallet connect, wrong-network recovery, transaction failures, explorer links, and receipt verification.

- [ ] **Step 4: Run final acceptance**

Run:

```powershell
npm test
npm run build
npm run check:atlantic
```

Expected: PASS.
