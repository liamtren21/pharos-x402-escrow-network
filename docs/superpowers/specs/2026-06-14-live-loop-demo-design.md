# Live Loop Demo Design

## Goal

Add a public, wallet-free demo mode to the existing Pharos escrow dashboard.
The first screen must immediately show how Release 2 works through a continuous
45-60 second loop:

1. agent identity discovery;
2. x402 challenge negotiation;
3. escrow job creation and funding;
4. encrypted Walrus artifact handling;
5. verification and settlement;
6. receipt-derived reputation update.

The loop teaches the protocol without submitting a transaction on every cycle.

## Product Model

The dashboard has two modes:

- `Live Demo` is the default. It runs automatically and requires no wallet.
- `Interactive` preserves the existing MetaMask-driven Release 1 workflow.

The demo is hybrid:

- animation advances through a deterministic scenario;
- every cycle reads current production testnet health, agents, and reputation
  from the deployed Release 2 Worker;
- deployed contract addresses, Atlantic explorer links, Walrus provider status,
  and the latest indexed identity/reputation values are real;
- transaction-like identifiers used only for narration are labelled as
  simulated and are never presented as new on-chain transactions.

This avoids exposing signing keys or continuously spending testnet gas.

## Interface

The primary Live Demo surface contains:

- a compact mode switch for `Live Demo` and `Interactive`;
- a status bar with Atlantic, Worker, Supabase indexer, and Walrus status;
- a protocol flow with six stable stages and an animated active connector;
- a focused stage panel showing the current actor, action, canonical system,
  and resulting commitment;
- live counters for completed loops, active agents, completed jobs, and settled
  value;
- a bounded event console showing recent stage transitions;
- pause/resume and speed controls;
- links to the Release 2 contracts and public APIs.

The UI keeps existing dark operational styling but removes marketing-scale
composition. It remains dense, readable, and responsive.

## Demo State Machine

The loop is a pure frontend state machine:

`identity -> x402 -> escrow -> walrus -> settlement -> reputation -> identity`

Each stage has:

- a fixed duration derived from the selected speed;
- an entering event;
- a completion event;
- a display payload built from live API data plus deterministic demo copy.

At the start of every loop the dashboard refreshes:

- `GET /v1/health`;
- `GET /v1/agents`;
- `GET /v1/reputation`.

Walrus provider availability is checked with a bounded public request. Failure
of one dependency marks that dependency degraded and pauses at the affected
stage for one interval; the next interval retries. The page never enters an
unbounded request loop.

## Data And Security

No private key, service-role key, Worker admin token, or artifact encryption key
is included in the frontend.

The browser only accesses public endpoints and public explorer URLs. The demo
does not invoke the authenticated indexer endpoint and does not create on-chain
state.

Interactive mode continues to use MetaMask and the existing validated service
API. Live Demo and Interactive state are isolated so switching modes cannot
accidentally trigger wallet actions.

## Accessibility And Motion

- Pause/resume is always available.
- `prefers-reduced-motion` disables animated connectors and defaults the loop
  to paused.
- Stage changes are exposed through an `aria-live="polite"` region.
- Controls have stable dimensions and visible focus states.
- Mobile uses a single-column flow without overlapping labels or controls.

## Testing

Unit tests cover:

- deterministic stage order and wraparound;
- pause/resume and speed changes;
- live API normalization;
- degraded dependency handling;
- no wallet calls while Live Demo is active;
- mode switching without state leakage.

Browser verification covers desktop and mobile layouts, automatic progression,
reduced motion, public API rendering, and non-overlapping controls.

## Deployment

The web build will use the public Release 2 Worker URL by default and will be
deployed as a static public demo. The final deployment must expose a stable URL,
load without environment secrets, and show live Release 2 data on first visit.
