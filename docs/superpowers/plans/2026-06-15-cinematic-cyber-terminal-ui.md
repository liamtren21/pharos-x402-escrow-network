# Cinematic Cyber Terminal UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Redesign both Pharos web modes as one cinematic cyber terminal while preserving all existing demo, wallet, API, and protocol behavior.

**Architecture:** Keep state and protocol logic in the existing React components, add a shared presentational network backdrop, expose semantic mode/tone state through classes and data attributes, and rebuild the visual layer in the existing stylesheet. Install only the UI/testing skills linked by the catalog that directly support this task, because `VoltAgent/awesome-agent-skills` is an index rather than an installable skill bundle.

**Tech Stack:** React 19, TypeScript 6, Vite 8, Vitest, Testing Library, Lucide React, CSS animations/SVG, Playwright skill tooling.

---

## File Structure

- Create `docs/awesome-agent-skills-inventory.md`: catalog scope, category summary, selected skill sources, and installation record.
- Create `apps/web/src/components/NetworkBackdrop.tsx`: decorative shared topology/grid layer with mode and tone hooks.
- Create `apps/web/test/visual-shell.test.tsx`: semantic tests for shared shell, backdrop, tone state, and reduced-motion-safe markup.
- Modify `apps/web/src/App.tsx`: expose active mode to the shared visual shell and render the backdrop.
- Modify `apps/web/src/components/Header.tsx`: refine command-header anatomy without changing mode behavior.
- Modify `apps/web/src/components/LiveDemo.tsx`: expose active scenario/stage tone and group cinematic sections.
- Modify `apps/web/src/components/ProtocolFlow.tsx`: add accessible state metadata and signal-layer markup.
- Modify `apps/web/src/components/DemoStagePanel.tsx`: strengthen HUD anatomy while preserving visible data and headings.
- Modify `apps/web/src/components/DemoEventLog.tsx`: fix the malformed separator and add terminal row metadata.
- Modify `apps/web/src/components/InteractiveDashboard.tsx`: expose lifecycle state and group operational regions.
- Modify `apps/web/src/components/JobForm.tsx`: add presentation hooks while retaining all actions and labels.
- Modify `apps/web/src/components/LifecycleTimeline.tsx`: add explicit step state metadata for signal styling.
- Modify `apps/web/src/components/NetworkRail.tsx`: add terminal grouping hooks and safe link attributes.
- Modify `apps/web/src/components/ReceiptPanel.tsx`: add verified/mismatch state hooks.
- Replace `apps/web/src/styles.css`: implement shared design tokens, cinematic topology, terminal panels, animation, responsive behavior, and reduced motion.
- Modify `apps/web/index.html`: update browser theme color to the final near-black navy token.

### Task 1: Install And Inventory The Skill Catalog

**Files:**
- Create: `docs/awesome-agent-skills-inventory.md`
- External clone: `C:\Users\XuanCanh\.agents\catalogs\awesome-agent-skills`
- External installs: `C:\Users\XuanCanh\.codex\skills\baseline-ui`, `fixing-accessibility`, `fixing-motion-performance`, `ui-ux-pro-max`, `playwright-skill`

- [ ] **Step 1: Clone the catalog to a stable tools location**

Run:

```powershell
$catalog = 'C:\Users\XuanCanh\.agents\catalogs\awesome-agent-skills'
New-Item -ItemType Directory -Force (Split-Path $catalog) | Out-Null
if (Test-Path $catalog) {
  git -C $catalog pull --ff-only
} else {
  git clone https://github.com/VoltAgent/awesome-agent-skills.git $catalog
}
```

Expected: the catalog exists at the stable path and `git -C $catalog status --short` is empty.

- [ ] **Step 2: Generate a machine-readable catalog summary**

Run:

```powershell
$readme = Get-Content -Raw "$catalog\README.md"
$entries = [regex]::Matches($readme, '\*\*\[([^\]]+)\]\(([^\)]+)\)\*\*\s*-\s*([^\r\n]+)') | ForEach-Object {
  [pscustomobject]@{
    Name = $_.Groups[1].Value
    Url = $_.Groups[2].Value
    Description = $_.Groups[3].Value
  }
}
$entries.Count
$entries | Group-Object { ($_.Name -split '/')[0] } | Sort-Object Count -Descending | Select-Object Count, Name
```

Expected: the command reports the complete set of structured README entries and their publisher distribution. Record the exact count rather than copying the README badge.

- [ ] **Step 3: Install the five task-relevant source skills**

Run from `C:\Users\XuanCanh\.codex\skills\.system\skill-installer`:

```powershell
python scripts/install-skill-from-github.py --repo ibelick/ui-skills --path skills/baseline-ui skills/fixing-accessibility skills/fixing-motion-performance
python scripts/install-skill-from-github.py --repo nextlevelbuilder/ui-ux-pro-max-skill --path .claude/skills/ui-ux-pro-max
python scripts/install-skill-from-github.py --repo lackeyjb/playwright-skill --path skills/playwright-skill
```

Expected: each destination is created under `C:\Users\XuanCanh\.codex\skills`. If a destination already exists, compare its origin/version and keep the existing copy rather than overwriting it blindly.

- [ ] **Step 4: Write the catalog inventory document**

Create `docs/awesome-agent-skills-inventory.md` with:

```markdown
# Awesome Agent Skills Inventory

## Source

- Catalog: `VoltAgent/awesome-agent-skills`
- Local clone: `C:\Users\XuanCanh\.agents\catalogs\awesome-agent-skills`
- Catalog type: curated link index; not an installable skill bundle
- Structured entries inspected: `1119` at the June 15, 2026 catalog revision

## Coverage

Summarize the publisher/category distribution generated from the README and state
that every structured entry was indexed by name, source URL, and description.

## Skills Applied To This Redesign

- `baseline-ui`: interface quality constraints
- `fixing-accessibility`: keyboard, semantics, contrast, and motion accessibility
- `fixing-motion-performance`: compositor-safe animation and reduced motion
- `ui-ux-pro-max`: design-system and responsive UI guidance
- `playwright-skill`: browser interaction and screenshot verification

## Selection Rationale

The catalog spans unrelated domains. Installing every linked repository would
create conflicts, increase attack surface, and add no value to this React UI task.
Only directly relevant skills are installed; the full catalog remains locally
searchable for future work.
```

If the catalog updates before execution, replace `1119` with the newly generated
count and record the catalog commit hash.

- [ ] **Step 5: Verify the inventory and installed skill files**

Run:

```powershell
Get-ChildItem 'C:\Users\XuanCanh\.codex\skills' -Directory | Where-Object Name -in @('baseline-ui','fixing-accessibility','fixing-motion-performance','ui-ux-pro-max','playwright-skill')
Get-Content -Raw docs/awesome-agent-skills-inventory.md
git diff --check -- docs/awesome-agent-skills-inventory.md
```

Expected: five skill directories are present and the inventory has no whitespace errors.

- [ ] **Step 6: Commit the inventory**

```powershell
git add docs/awesome-agent-skills-inventory.md
git commit -m "docs: inventory UI agent skills"
```

### Task 2: Add The Shared Cinematic Shell

**Files:**
- Create: `apps/web/src/components/NetworkBackdrop.tsx`
- Create: `apps/web/test/visual-shell.test.tsx`
- Modify: `apps/web/src/App.tsx`
- Modify: `apps/web/src/components/Header.tsx`

- [ ] **Step 1: Write the failing shell tests**

Create `apps/web/test/visual-shell.test.tsx`:

```tsx
// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import App from "../src/App.js";

afterEach(cleanup);

describe("cinematic visual shell", () => {
  it("renders a decorative network backdrop outside the application content", () => {
    const { container } = render(<App />);
    const shell = container.querySelector(".app-shell");
    const backdrop = container.querySelector(".network-backdrop");
    expect(shell?.getAttribute("data-mode")).toBe("demo");
    expect(backdrop?.getAttribute("aria-hidden")).toBe("true");
    expect(backdrop?.querySelectorAll(".topology-node").length).toBeGreaterThan(5);
  });

  it("updates the shell mode without invoking the wallet", () => {
    const { container } = render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Interactive" }));
    expect(container.querySelector(".app-shell")?.getAttribute("data-mode")).toBe("interactive");
  });
});
```

- [ ] **Step 2: Run the new test to verify failure**

Run:

```powershell
npm run test -w @pharos-escrow/web -- visual-shell.test.tsx
```

Expected: FAIL because `.app-shell` and `.network-backdrop` do not exist.

- [ ] **Step 3: Implement the decorative backdrop**

Create `apps/web/src/components/NetworkBackdrop.tsx`:

```tsx
const nodes = [
  [8, 18], [20, 72], [31, 34], [43, 84], [55, 17], [67, 59],
  [77, 28], [89, 76], [95, 42],
] as const;

export function NetworkBackdrop() {
  return (
    <div className="network-backdrop" aria-hidden="true">
      <div className="backdrop-grid" />
      <div className="backdrop-orbit backdrop-orbit-a" />
      <div className="backdrop-orbit backdrop-orbit-b" />
      <svg className="topology-map" viewBox="0 0 100 100" preserveAspectRatio="none">
        <path className="topology-link" d="M8 18 31 34 55 17 77 28 95 42" />
        <path className="topology-link topology-link-alt" d="M20 72 43 84 67 59 89 76" />
        <path className="topology-link topology-link-cross" d="M31 34 43 84M55 17 67 59M77 28 89 76" />
      </svg>
      {nodes.map(([left, top], index) => (
        <i
          className="topology-node"
          style={{ left: `${left}%`, top: `${top}%`, animationDelay: `${index * -0.7}s` }}
          key={`${left}-${top}`}
        />
      ))}
      <div className="signal-scan" />
    </div>
  );
}
```

- [ ] **Step 4: Wrap App with mode-aware shell markup**

Update `apps/web/src/App.tsx` so the return body is:

```tsx
return (
  <div className="app-shell" data-mode={mode}>
    <NetworkBackdrop />
    <div className="app">
      <Header mode={mode} onModeChange={setMode} />
      {mode === "demo" ? <LiveDemo /> : <InteractiveDashboard />}
    </div>
  </div>
);
```

Import `NetworkBackdrop` from `./components/NetworkBackdrop.js`.

- [ ] **Step 5: Refine header markup without changing labels**

In `Header.tsx`, add `header-brand-copy`, `header-telemetry`, and `mode-switch-track` hooks; preserve the exact accessible button names `Live Demo` and `Interactive`. Add `aria-pressed={mode === ...}` to both mode buttons.

- [ ] **Step 6: Run shell and mode tests**

Run:

```powershell
npm run test -w @pharos-escrow/web -- visual-shell.test.tsx app-mode.test.tsx
```

Expected: PASS.

- [ ] **Step 7: Commit the shared shell**

```powershell
git add apps/web/src/App.tsx apps/web/src/components/Header.tsx apps/web/src/components/NetworkBackdrop.tsx apps/web/test/visual-shell.test.tsx
git commit -m "feat(web): add cinematic network shell"
```

### Task 3: Add Semantic State Hooks To Live Demo

**Files:**
- Modify: `apps/web/test/live-demo.test.tsx`
- Modify: `apps/web/src/components/LiveDemo.tsx`
- Modify: `apps/web/src/components/ProtocolFlow.tsx`
- Modify: `apps/web/src/components/DemoStagePanel.tsx`
- Modify: `apps/web/src/components/DemoEventLog.tsx`

- [ ] **Step 1: Write failing state-hook assertions**

Add a test to `apps/web/test/live-demo.test.tsx`:

```tsx
it("exposes scenario and stage state to the cinematic presentation layer", () => {
  const { container } = render(
    <LiveDemo loadSnapshot={vi.fn().mockResolvedValue(snapshot)} />,
  );
  const demo = container.querySelector(".live-demo");
  expect(demo?.getAttribute("data-scenario")).toBe("happy");
  expect(demo?.getAttribute("data-stage")).toBe("identity");
  expect(container.querySelector(".flow-stage.is-active")?.getAttribute("aria-current")).toBe("step");
});
```

- [ ] **Step 2: Run the targeted test and verify failure**

Run:

```powershell
npm run test -w @pharos-escrow/web -- live-demo.test.tsx
```

Expected: FAIL on missing `data-scenario`, `data-stage`, or `aria-current`.

- [ ] **Step 3: Expose tone and state in LiveDemo**

Set the main element to:

```tsx
<main
  className={`live-demo tone-${stage.color}`}
  data-scenario={playbackScenario}
  data-stage={stageId}
>
```

Group the dependency strip, protocol flow, and stage panel inside a new
`<div className="demo-cinematic-core">` while retaining their existing order.

- [ ] **Step 4: Add explicit protocol-flow state markup**

In `ProtocolFlow.tsx`, set `aria-current={state === "active" ? "step" : undefined}`
on each `<li>` and add these decorative children inside `.flow-node`:

```tsx
<span className="flow-node-ring" aria-hidden="true" />
<span className="flow-node-pulse" aria-hidden="true" />
```

Add `<span className="flow-signal" aria-hidden="true" />` inside each connector.

- [ ] **Step 5: Refine the stage HUD and event terminal hooks**

In `DemoStagePanel.tsx`, add `stage-copy`, `stage-result-copy`, and
`stage-evidence` wrapper classes without changing headings or values. In
`DemoEventLog.tsx`, replace the malformed `Â·` text with `&middot;` rendered as
`{" · "}` and add `data-tone={event.tone}` to each event row.

- [ ] **Step 6: Run the Live Demo tests**

Run:

```powershell
npm run test -w @pharos-escrow/web -- live-demo.test.tsx demo-model.test.ts demo-api.test.ts
```

Expected: PASS with existing scenario, timing, metrics, and evidence behavior unchanged.

- [ ] **Step 7: Commit Live Demo presentation hooks**

```powershell
git add apps/web/src/components/LiveDemo.tsx apps/web/src/components/ProtocolFlow.tsx apps/web/src/components/DemoStagePanel.tsx apps/web/src/components/DemoEventLog.tsx apps/web/test/live-demo.test.tsx
git commit -m "feat(web): expose cinematic demo state"
```

### Task 4: Add Semantic State Hooks To Interactive Mode

**Files:**
- Create: `apps/web/test/interactive-presentation.test.tsx`
- Modify: `apps/web/src/components/InteractiveDashboard.tsx`
- Modify: `apps/web/src/components/JobForm.tsx`
- Modify: `apps/web/src/components/LifecycleTimeline.tsx`
- Modify: `apps/web/src/components/NetworkRail.tsx`
- Modify: `apps/web/src/components/ReceiptPanel.tsx`

- [ ] **Step 1: Write focused component tests for lifecycle and receipt states**

Create `apps/web/test/interactive-presentation.test.tsx` using direct component
renders so no wallet/config setup is required:

```tsx
// @vitest-environment jsdom

import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LifecycleTimeline } from "../src/components/LifecycleTimeline.js";
import { ReceiptPanel } from "../src/components/ReceiptPanel.js";

afterEach(cleanup);

describe("interactive presentation state", () => {
  it("marks completed, active, and pending lifecycle steps", () => {
    const { container } = render(
      <LifecycleTimeline progress={2} busy="" hashes={{}} onService={vi.fn()} onSettle={vi.fn()} />,
    );
    expect(container.querySelectorAll('[data-step-state="complete"]')).toHaveLength(2);
    expect(container.querySelectorAll('[data-step-state="active"]')).toHaveLength(1);
    expect(container.querySelectorAll('[data-step-state="pending"]')).toHaveLength(5);
  });

  it("marks an empty receipt terminal explicitly", () => {
    const { container } = render(<ReceiptPanel />);
    expect(container.querySelector(".receipt")?.getAttribute("data-receipt-state")).toBe("empty");
  });
});
```

- [ ] **Step 2: Run the new test to verify failure**

Run:

```powershell
npm run test -w @pharos-escrow/web -- interactive-presentation.test.tsx
```

Expected: FAIL because the data attributes are missing.

- [ ] **Step 3: Expose dashboard lifecycle state**

Set the Interactive main element to:

```tsx
<main
  className="interactive-dashboard"
  data-job-state={jobId ? states[state].toLowerCase() : "idle"}
  data-busy={busy || undefined}
>
```

Wrap `.workspace` and the receipt in `<div className="interactive-console">`.

- [ ] **Step 4: Mark lifecycle states explicitly**

In `LifecycleTimeline.tsx`, compute:

```tsx
const stepState = done ? "complete" : active ? "active" : "pending";
```

Set `data-step-state={stepState}` and `aria-current={active ? "step" : undefined}`
on each `.step`. Add a decorative `<span className="step-signal" aria-hidden="true" />`
inside `.step-node`.

- [ ] **Step 5: Add stable panel hooks**

Add `data-panel="job"` to `JobForm`, `data-panel="network"` to `NetworkRail`,
and `rel="noreferrer"` to every external NetworkRail link. Set the ReceiptPanel
section attribute to:

```tsx
data-receipt-state={!data ? "empty" : data.verified ? "verified" : "mismatch"}
```

- [ ] **Step 6: Run interactive presentation and mode tests**

Run:

```powershell
npm run test -w @pharos-escrow/web -- interactive-presentation.test.tsx app-mode.test.tsx protocol.test.ts wallet.test.ts
```

Expected: PASS.

- [ ] **Step 7: Commit interactive presentation hooks**

```powershell
git add apps/web/src/components/InteractiveDashboard.tsx apps/web/src/components/JobForm.tsx apps/web/src/components/LifecycleTimeline.tsx apps/web/src/components/NetworkRail.tsx apps/web/src/components/ReceiptPanel.tsx apps/web/test/interactive-presentation.test.tsx
git commit -m "feat(web): expose interactive terminal state"
```

### Task 5: Implement The Cinematic Cyber Terminal Design System

**Files:**
- Modify: `apps/web/src/styles.css`
- Modify: `apps/web/index.html`

- [ ] **Step 1: Define the final design tokens and global shell**

Replace the current root variables with named tokens for background, panel,
border, text, cyan, violet, green, amber, and coral. The root block must include:

```css
:root {
  font-family: Manrope, system-ui, sans-serif;
  color: #eaf4ff;
  background: #02050d;
  --bg: #02050d;
  --bg-raised: #050b17;
  --panel: rgba(7, 16, 31, 0.82);
  --panel-strong: rgba(9, 21, 40, 0.94);
  --line: rgba(93, 138, 183, 0.22);
  --line-hot: rgba(70, 226, 255, 0.62);
  --text: #eaf4ff;
  --muted: #7590ae;
  --cyan: #46e2ff;
  --blue: #4f8cff;
  --violet: #a875ff;
  --good: #48e7a1;
  --amber: #ffc85a;
  --coral: #ff687d;
  --shadow: 0 26px 80px rgba(0, 0, 0, 0.42);
}
```

Style `.app-shell`, `.network-backdrop`, `.backdrop-grid`, `.topology-map`,
`.topology-link`, `.topology-node`, `.signal-scan`, and `.app` so the backdrop is
fixed, pointer-inert, and always behind content.

- [ ] **Step 2: Build the shared terminal component language**

Restyle header, buttons, controls, `.panel`, `.demo-stage-panel`,
`.demo-event-log`, `.release2-links`, metrics, inputs, and status surfaces with:

- 8-12px corner radii rather than pill-heavy shapes;
- sharp low-opacity borders plus a single hot edge;
- translucent navy surfaces with text-safe blur;
- uppercase mono telemetry labels;
- stable hover/focus borders and inset scans;
- no animated transform on controls or dense text panels.

- [ ] **Step 3: Implement Live Demo cinematic motion**

Add compositor-safe keyframes for topology drift, node pulse, connector signal,
stage reveal, event flash, and scan movement. Animate only `transform` and
`opacity` except the existing connector width progress. Bind scenario state to
semantic colors using selectors such as:

```css
.live-demo[data-scenario="security"] { --scenario-signal: var(--coral); }
.live-demo[data-scenario="recovery"] { --scenario-signal: var(--amber); }
.live-demo[data-scenario^="dispute-"] { --scenario-signal: var(--violet); }
```

The active flow node must remain readable when its glow is removed.

- [ ] **Step 4: Implement the Interactive command terminal**

Preserve the current three-column desktop workspace while visually separating
job controls, lifecycle execution, network telemetry, and receipt verification.
Use `[data-step-state]`, `[data-job-state]`, and `[data-receipt-state]` to drive
signal colors. Keep transaction hashes and error messages selectable and never
place animated layers above them.

- [ ] **Step 5: Implement responsive layouts**

Use breakpoints at approximately 1180px and 760px:

- wide: six-stage horizontal flow and three-column Interactive console;
- tablet: two-column Interactive workspace with network rail spanning width;
- mobile: one column, full-width controls, two-column protocol stage grid,
  safely truncated hashes, lower backdrop density, no page-level overflow.

Add `min-width: 0` to all grid children that contain hashes, selects, or long
evidence strings.

- [ ] **Step 6: Implement reduced motion**

The final stylesheet must contain:

```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    scroll-behavior: auto !important;
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
  }

  .signal-scan,
  .flow-signal,
  .flow-node-pulse {
    display: none;
  }
}
```

- [ ] **Step 7: Update browser chrome color**

Set `<meta name="theme-color" content="#02050d" />` in `apps/web/index.html`.

- [ ] **Step 8: Run static and component verification**

Run:

```powershell
git diff --check -- apps/web/src/styles.css apps/web/index.html
npm run test -w @pharos-escrow/web
npm run build -w @pharos-escrow/web
```

Expected: all web tests pass and Vite emits a production build without TypeScript or CSS errors.

- [ ] **Step 9: Commit the visual system**

```powershell
git add apps/web/src/styles.css apps/web/index.html
git commit -m "feat(web): apply cinematic cyber terminal design"
```

### Task 6: Browser Verification And Visual Repair

**Files:**
- Modify: `apps/web/src/styles.css`
- Modify only when browser evidence identifies a markup defect: `apps/web/src/components/Header.tsx`, `apps/web/src/components/LiveDemo.tsx`, `apps/web/src/components/ProtocolFlow.tsx`, `apps/web/src/components/DemoStagePanel.tsx`, `apps/web/src/components/InteractiveDashboard.tsx`, `apps/web/src/components/LifecycleTimeline.tsx`

- [ ] **Step 1: Start the web app**

Run:

```powershell
npm run dev:web -- --host 127.0.0.1
```

Expected: Vite serves the app at `http://127.0.0.1:5173` without console build errors.

- [ ] **Step 2: Verify Live Demo at desktop width**

Using Playwright browser automation, open the app at 1440x1000 and verify:

- header and mode switch are fully visible;
- topology stays behind readable content;
- six protocol nodes fit in one row;
- active signal, stage HUD, metrics, event terminal, and links are visible;
- pause/resume, speed, and each scenario selection update the real UI state;
- browser console has no errors.

Capture a screenshot to `artifacts/ui/cinematic-live-demo-desktop.png`.

- [ ] **Step 3: Verify scenario visual states**

Select Happy Path, Security / Rejection, Recovery / Degraded, and one dispute
scenario. Confirm cyan/green, coral, amber, and violet state colors respectively,
while simulation and degraded labels remain explicit text.

- [ ] **Step 4: Verify Interactive mode at desktop width**

Switch to Interactive without connecting a wallet. Confirm the job form,
lifecycle, network rail, and receipt terminal preserve all labels and disabled
states. Confirm no wallet request fires until `Connect MetaMask` is clicked.

Capture `artifacts/ui/cinematic-interactive-desktop.png`.

- [ ] **Step 5: Verify tablet and mobile widths**

At 900x1000 and 390x844, verify both modes for:

- no page-level horizontal scroll;
- no clipped scenario or speed select;
- readable stage/evidence text;
- stable header mode controls;
- one-column Interactive reading order;
- reduced backdrop density.

Capture `artifacts/ui/cinematic-live-demo-mobile.png` and
`artifacts/ui/cinematic-interactive-mobile.png`.

- [ ] **Step 6: Verify reduced motion and keyboard navigation**

Emulate `prefers-reduced-motion: reduce`, reload, and confirm the scan, node
pulse, and signal trail are absent. Navigate the header, demo controls, links,
inputs, and action buttons by keyboard and confirm every focus target is visible.

- [ ] **Step 7: Repair all material mismatches**

For every observed clipping, overlap, unreadable contrast, stale animation,
or console error, add a concrete entry to a temporary mismatch ledger, fix it,
and repeat the affected viewport check. Do not leave a fixable visual issue for
the final response.

- [ ] **Step 8: Re-run the full web checks after repairs**

Run:

```powershell
npm run test -w @pharos-escrow/web
npm run build -w @pharos-escrow/web
git diff --check
```

Expected: PASS.

- [ ] **Step 9: Commit browser-driven repairs**

```powershell
git add apps/web/src apps/web/test apps/web/index.html
git commit -m "fix(web): finish responsive terminal polish"
```

### Task 7: Final Regression And Worktree Audit

**Files:**
- No planned source changes

- [ ] **Step 1: Run the complete web suite and production build**

```powershell
npm run test -w @pharos-escrow/web
npm run build -w @pharos-escrow/web
```

Expected: all tests and build pass.

- [ ] **Step 2: Confirm protocol-facing files were not changed by the redesign**

Run:

```powershell
git diff 1f2d3f1..HEAD -- apps/web/src/api.ts apps/web/src/config.ts apps/web/src/protocol.ts apps/web/src/wallet.ts apps/web/src/demo/api.ts apps/web/src/demo/model.ts
```

Expected: no redesign diff in protocol, wallet, API, or demo state-machine files.

- [ ] **Step 3: Audit the final diff and unrelated user changes**

Run:

```powershell
git status --short
git log -6 --oneline
git diff --check
```

Expected: redesign commits are present; unrelated pre-existing changes remain untouched and unstaged.

- [ ] **Step 4: Record final evidence**

In the completion message, report the installed skill names, inventory path,
design spec path, browser viewport checks, screenshots, tests/build results,
core interaction path verified, and any intentional deviations. State explicitly
whether material visual mismatches remain.
