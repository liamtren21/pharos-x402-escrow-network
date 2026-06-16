---
version: alpha
name: Pharos-Escrow-Design
source: VoltAgent awesome-design-md / design-md/voltagent
---

# Pharos Escrow Design

Pharos uses a Voltagent-inspired developer console language: a continuous
near-black canvas, one electric emerald accent, calm Inter typography, SF Mono
for evidence and counters, and precise hairline panels instead of heavy glow or
marketing-card decoration.

## Tokens

- Canvas: `#101010`
- Canvas soft: `#1a1a1a`
- Text: `#f2f2f2`
- Body: `#bdbdbd`
- Muted: `#8b949e`
- Hairline: `#3d3a39`
- Accent: `#00d992`
- Accent soft: `#2fd6a1`

## Typography

- UI and display: Inter, system-ui
- Evidence, addresses, counters: SFMono-Regular, Menlo, Consolas, monospace
- Hero headlines are calm, regular-weight display text. Do not use heavy
  billboard weight.
- Uppercase technical labels use tracked Inter, not decorative mono.

## Components

- Buttons are 6px rounded rectangles with hairline borders.
- Active or primary actions may use emerald fill with near-black text.
- Panels are dark hairline containers with no material shadow.
- Status chips may be pill-shaped; regular controls should not be pills.
- Protocol and lifecycle routes use emerald as the active signal. Other
  semantic states may appear only as small local indicators.

## Layout

- The Live Demo is an operator console, not a marketing landing page.
- The protocol route is the main canvas.
- Metrics and network dependency state are side rails, not the main story.
- Interactive mode keeps client actions, lifecycle route, and evidence rail
  visually distinct on desktop.
- Mobile preserves visual order and keyboard order: primary action surfaces
  before secondary telemetry.

## Guardrails

- Avoid multicolor gradients and large decorative glow fields.
- Avoid large blur/backdrop-filter surfaces.
- Do not invent protocol data or outcomes for visual effect.
- Keep hashes, evidence, failures, disabled states, and wallet actions readable.
