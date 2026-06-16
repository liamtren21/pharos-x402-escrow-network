import { describe, expect, it } from "vitest";

import {
  appendDemoEvent,
  demoScenarios,
  demoStages,
  nextDemoScenario,
  nextDemoStage,
  projectDemoStage,
  stageDuration,
  type DemoEvent,
} from "../src/demo/model.js";

describe("live demo model", () => {
  it("advances through every protocol stage and wraps to identity", () => {
    expect(demoStages.map((stage) => stage.id)).toEqual([
      "identity",
      "x402",
      "escrow",
      "walrus",
      "settlement",
      "reputation",
    ]);
    expect(nextDemoStage("identity")).toBe("x402");
    expect(nextDemoStage("reputation")).toBe("identity");
  });

  it("uses stable stage durations for each speed", () => {
    expect(stageDuration("normal")).toBe(7_500);
    expect(stageDuration("fast")).toBe(4_000);
    expect(stageDuration("slow")).toBe(12_000);
  });

  it("keeps only the newest eight console events", () => {
    const events = Array.from({ length: 10 }, (_, index): DemoEvent => ({
      id: String(index),
      stage: "identity",
      title: `Event ${index}`,
      detail: "detail",
      timestamp: index,
      tone: "info",
    })).reduce(appendDemoEvent, []);

    expect(events).toHaveLength(8);
    expect(events[0]?.id).toBe("9");
    expect(events[7]?.id).toBe("2");
  });

  it("ignores an event that has already been recorded", () => {
    const event: DemoEvent = {
      id: "loop-1-identity",
      stage: "identity",
      title: "Agent identity",
      detail: "Resolve identity",
      timestamp: 1,
      tone: "info",
    };

    expect(appendDemoEvent([event], event)).toEqual([event]);
  });

  it("defines selectable protocol scenarios", () => {
    expect(demoScenarios.map((scenario) => scenario.id)).toEqual([
      "happy",
      "dispute-worker-win",
      "dispute-client-win",
      "dispute-split",
      "dispute-timeout",
      "security",
      "recovery",
      "auto",
    ]);
  });

  it("projects rejected and degraded outcomes onto canonical stages", () => {
    expect(projectDemoStage("security", "x402")).toMatchObject({
      tone: "warning",
      result: expect.stringContaining("rejected"),
      simulated: true,
    });
    expect(projectDemoStage("recovery", "walrus")).toMatchObject({
      tone: "warning",
      result: expect.stringContaining("retry"),
      simulated: true,
    });
    expect(projectDemoStage("happy", "walrus")).toMatchObject({
      tone: "success",
      simulated: false,
    });
  });

  it("rotates automatic scenarios in a deterministic order", () => {
    expect(nextDemoScenario("happy")).toBe("dispute-worker-win");
    expect(nextDemoScenario("dispute-worker-win")).toBe("dispute-client-win");
    expect(nextDemoScenario("dispute-client-win")).toBe("dispute-split");
    expect(nextDemoScenario("dispute-split")).toBe("dispute-timeout");
    expect(nextDemoScenario("dispute-timeout")).toBe("security");
    expect(nextDemoScenario("security")).toBe("recovery");
    expect(nextDemoScenario("recovery")).toBe("happy");
  });

  it("projects dispute outcomes onto the settlement stage", () => {
    expect(projectDemoStage("dispute-worker-win", "settlement")).toMatchObject({
      tone: "success",
      result: expect.stringContaining("worker"),
    });
    expect(projectDemoStage("dispute-client-win", "settlement")).toMatchObject({
      tone: "warning",
      result: expect.stringContaining("client"),
    });
    expect(projectDemoStage("dispute-split", "settlement")).toMatchObject({
      result: expect.stringContaining("60/40"),
    });
    expect(projectDemoStage("dispute-timeout", "settlement")).toMatchObject({
      tone: "warning",
      result: expect.stringContaining("timeout"),
    });
  });
});
