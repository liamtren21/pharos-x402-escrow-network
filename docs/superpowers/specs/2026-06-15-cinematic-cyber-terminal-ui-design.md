# Cinematic Cyber Terminal UI Design

## Goal

Redesign the Pharos x402 Escrow web demo as a cinematic cyber terminal that
combines an immersive protocol showcase with a dense operational console. The
Live Demo and Interactive modes must share one coherent visual system while
preserving all existing protocol, API, wallet, and scenario behavior.

## Product Direction

The interface combines two complementary qualities:

- a cinematic protocol presentation with strong stage transitions, network
  topology, signal trails, and state-driven color;
- a dense cyber terminal with compact telemetry, event streams, lifecycle
  controls, transaction evidence, and readable technical detail.

The result should feel like a live network operations surface rather than a
marketing landing page. Visual effects support comprehension of protocol state
and must never obscure controls, evidence, hashes, errors, or wallet actions.

All visible interface copy remains in English.

## Scope

The redesign covers both existing application modes:

- `Live Demo` remains the default wallet-free protocol walkthrough.
- `Interactive` retains the MetaMask-driven testnet workflow.

The work may restructure presentational components and CSS, but it must not
change protocol state transitions, public API contracts, wallet permissions,
transaction semantics, demo scenarios, or deployment addresses.

## Shared Visual System

### Color

Use a near-black navy foundation with layered transparent surfaces. Electric
cyan is the primary signal color, ultraviolet is the secondary network color,
green indicates healthy or completed state, amber indicates degraded state,
and coral indicates rejection, fault, or destructive outcomes.

State color must be semantic and consistent across topology, stages, metrics,
events, warnings, lifecycle actions, and receipt status.

### Typography

Use Manrope for headings, descriptions, labels, and general interface copy.
Use DM Mono for telemetry, hashes, addresses, counters, network status, compact
controls, and event metadata. Type scale and line height must remain readable
at desktop and mobile widths.

### Components

The shared component language consists of:

- translucent terminal panels with sharp borders and restrained blur;
- HUD labels and compact state chips;
- illuminated protocol nodes and signal connectors;
- scan-line or edge-light button states without layout movement;
- compact metric cells and terminal-style data rows;
- visible keyboard focus and stable disabled states.

## Global Layout

The application header stays compact and sticky. It contains the product
identity, Atlantic network health, and the Live Demo/Interactive mode switch.
The header must remain usable at mobile widths without hiding the mode switch.

The page background uses layered gradients, a perspective grid, topology
nodes, and signal trails. Animated background elements stay outside dense text
regions or are masked beneath panel surfaces so content contrast remains high.

Desktop layouts use the available width for cinematic composition. Tablet and
mobile layouts collapse into a single-column terminal without horizontal page
overflow.

## Live Demo

The Live Demo is the cinematic observation surface.

- The command area introduces the active walkthrough and keeps scenario,
  playback, and speed controls immediately available.
- The dependency strip presents real Atlantic, Worker, indexer, and Walrus
  health as compact network telemetry.
- The six-stage protocol flow is the primary visual anchor. The active stage
  emits a pulse and sends a visible signal toward the next stage.
- The focused stage panel presents actor/system, action, result, scenario, and
  current evidence as a HUD without changing existing copy or data sources.
- Metrics and the protocol event stream remain visible below the primary
  visualization and update without shifting the layout.
- Public deployment and API links remain available as technical evidence.

Changing scenario creates a short visual reset and returns the flow to
Identity. Scenario semantics and the existing auto-rotation rules remain
unchanged.

## Interactive Mode

Interactive mode is a dense transaction command terminal using the same visual
system as Live Demo.

The desktop workspace retains three functional regions:

- job terms, balances, and client actions;
- lifecycle timeline and transaction workspace;
- network, contract, service, receipt, and evidence telemetry.

Lifecycle actions illuminate the corresponding route through the interface.
Transaction hashes, failures, wallet rejection details, and receipt evidence
remain stable and readable after state changes. The redesign must not combine
or hide actions in ways that alter the existing workflow.

## Motion And Interaction

Motion communicates network state:

- active stages pulse and transmit signal trails;
- topology color follows the current scenario or lifecycle state;
- new events enter with a short terminal flash;
- numeric metrics transition between values without changing their cell size;
- hover and focus use edge scans or illuminated borders without moving content;
- switching modes and scenarios uses brief transitions that do not delay input.

Animation may be implemented with CSS and SVG. No heavy animation dependency
is required. Effects must avoid sustained high-frequency flashing.

When `prefers-reduced-motion: reduce` is active, topology movement, signal
trails, number transitions, animated scans, and nonessential stage motion are
disabled. The protocol remains understandable through static color and labels.

## Responsive Behavior

At wide desktop sizes, Live Demo emphasizes the horizontal protocol flow and
Interactive mode preserves its three-region operational layout.

At tablet sizes, panels may wrap into two columns while retaining logical
reading order. At mobile sizes, all surfaces become one column, controls fill
available width, long hashes truncate safely, and evidence remains reachable.
Background effects reduce in density and complexity on smaller screens.

No viewport may have clipped primary controls, overlapping labels, accidental
page-level horizontal scrolling, or unreadable telemetry.

## Accessibility

- Preserve semantic headings, sections, labels, buttons, and existing ARIA
  live regions.
- Maintain visible keyboard focus on every interactive element.
- Do not rely on glow or color alone to communicate state; retain text labels,
  icons, or structural state changes.
- Keep control dimensions stable during animation and state transitions.
- Respect reduced-motion preferences throughout both modes.
- Maintain sufficient text and control contrast over all animated layers.

## Technical Boundaries

- Continue using React, Vite, TypeScript, Lucide icons, and the existing CSS
  architecture.
- Prefer focused presentational components for reusable background, status,
  and panel treatments rather than adding a UI framework.
- Keep all private keys and authenticated service credentials outside the
  browser bundle.
- Preserve current public endpoint use and all existing live/simulated labels.
- Do not invent new protocol data, transactions, addresses, or scenario
  outcomes for visual effect.

## Verification

Implementation verification must include:

- the existing web unit and component test suite;
- a production web build;
- Live Demo playback, pause, speed, scenario reset, and auto-rotation;
- Interactive wallet and lifecycle controls through mocked or existing test
  boundaries;
- desktop, tablet, and mobile visual inspection;
- keyboard focus and reduced-motion inspection;
- long address, hash, warning, degraded, rejection, and dispute states;
- confirmation that no primary control or content overflows its viewport.

The redesign is complete when both modes look like one cinematic cyber terminal,
the stronger effects remain subordinate to operational readability, and no
existing workflow or test contract regresses.
