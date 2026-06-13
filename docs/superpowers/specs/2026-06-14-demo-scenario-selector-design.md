# Demo Scenario Selector Design

## Goal

Add a scenario selector to the public looping demo so visitors can inspect
successful, rejected, and degraded protocol behavior without connecting a
wallet or spending testnet gas.

## Scenarios

The selector provides four options:

- `Happy Path`: the current successful six-stage protocol walkthrough.
- `Security / Rejection`: demonstrates expired or replayed x402 authorization,
  invalid artifact commitments, failed verification, and duplicate reputation
  contribution rejection.
- `Recovery / Degraded`: demonstrates unavailable public dependencies,
  read-only fallback behavior, retry, and eventual recovery.
- `Auto Rotate`: runs one scenario per complete loop in this order: Happy Path,
  Security / Rejection, Recovery / Degraded.

Every scenario retains the same six protocol stages: Identity, x402, Escrow,
Walrus, Settlement, and Reputation. Only the narrated action, result, tone,
evidence, dependency presentation, and event stream change.

## Interaction

The scenario selector sits beside playback speed in the command bar. Selecting
a scenario resets the walkthrough to Identity, starts a new displayed loop,
and records a scenario-change event. Pause and speed controls retain their
current behavior.

In `Auto Rotate`, the selected scenario advances only after Reputation wraps
back to Identity. Manual scenario modes never change automatically.

## Data Boundary

The demo continues to fetch public Release 2 health, agent, and reputation
projections. Scenario failures are explicitly labeled as simulation. They do
not submit transactions, mutate contracts, upload artifacts, expose service
credentials, connect a wallet, or spend gas.

Real public dependency degradation remains visible. In Recovery / Degraded,
the scenario overlays a narrated degradation state while retaining the latest
real metrics.

## Architecture

- Extend the demo model with scenario identifiers, labels, rotation order, and
  scenario-specific stage projections.
- Keep `demoStages` as the canonical protocol order.
- Add the selector to `DemoControls`.
- Let `LiveDemo` own scenario selection, auto-rotation, reset behavior, and
  scenario-aware evidence/events.
- Let `DemoStagePanel` render scenario tone and a simulation badge when the
  selected scenario is not Happy Path.

## Testing

Tests must cover:

- scenario metadata and deterministic auto-rotation order;
- manual scenario selection resets to Identity;
- Security / Rejection renders rejected results and simulation labeling;
- Recovery / Degraded renders degraded dependency state;
- Auto Rotate changes scenario only after a complete loop;
- scenario selection never invokes the wallet provider.

After unit/component tests pass, verify desktop and mobile layouts, selector
interaction, loop transitions, console output, and the deployed Pages URL.
