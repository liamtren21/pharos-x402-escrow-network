import { Gauge, Pause, Play, Rows3 } from "lucide-react";

import {
  demoScenarios,
  type DemoScenarioId,
  type DemoSpeed,
} from "../demo/model.js";

export function DemoControls({
  paused,
  scenario,
  speed,
  onPausedChange,
  onScenarioChange,
  onSpeedChange,
}: {
  paused: boolean;
  scenario: DemoScenarioId;
  speed: DemoSpeed;
  onPausedChange(paused: boolean): void;
  onScenarioChange(scenario: DemoScenarioId): void;
  onSpeedChange(speed: DemoSpeed): void;
}) {
  return (
    <div className="demo-controls">
      <button
        className="demo-playback"
        type="button"
        aria-label={paused ? "Resume demo" : "Pause demo"}
        onClick={() => onPausedChange(!paused)}
      >
        {paused ? <Play size={15} /> : <Pause size={15} />}
        {paused ? "Resume" : "Pause"}
      </button>
      <label className="scenario-control">
        <Rows3 size={15} />
        <span>Scenario</span>
        <select
          aria-label="Demo scenario"
          value={scenario}
          onChange={(event) =>
            onScenarioChange(event.target.value as DemoScenarioId)
          }
        >
          {demoScenarios.map((candidate) => (
            <option value={candidate.id} key={candidate.id}>
              {candidate.label}
            </option>
          ))}
        </select>
      </label>
      <label className="speed-control">
        <Gauge size={15} />
        <span>Speed</span>
        <select
          aria-label="Demo speed"
          value={speed}
          onChange={(event) => onSpeedChange(event.target.value as DemoSpeed)}
        >
          <option value="slow">Slow</option>
          <option value="normal">Normal</option>
          <option value="fast">Fast</option>
        </select>
      </label>
    </div>
  );
}
