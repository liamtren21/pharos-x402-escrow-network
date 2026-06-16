import { useState } from "react";

import { Header, type DashboardMode } from "./components/Header.js";
import { InteractiveDashboard } from "./components/InteractiveDashboard.js";
import { LiveDemo } from "./components/LiveDemo.js";
import { NetworkBackdrop } from "./components/NetworkBackdrop.js";
import "./styles.css";

export default function App() {
  const [mode, setMode] = useState<DashboardMode>("demo");

  return (
    <div className="app-shell" data-mode={mode}>
      <NetworkBackdrop />
      <div className="app">
        <Header mode={mode} onModeChange={setMode} />
        {mode === "demo" ? <LiveDemo /> : <InteractiveDashboard />}
      </div>
    </div>
  );
}
