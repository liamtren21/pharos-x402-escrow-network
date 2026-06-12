import { useEffect, useMemo, useState } from "react";
import type { JobTerms, SettlementReceipt } from "@pharos-escrow/protocol";
import type { Address, Hash, WalletClient } from "viem";
import { createServiceApi } from "./api";
import { loadDashboardConfig, type DashboardConfig } from "./config";
import { clientWrite, demoTerms, moduleSet, approveFunding, readJob, readReceipt, signCreateIntent, states } from "./protocol";
import { connectWallet } from "./wallet";
import { Header } from "./components/Header";
import { JobForm } from "./components/JobForm";
import { LifecycleTimeline } from "./components/LifecycleTimeline";
import { NetworkRail } from "./components/NetworkRail";
import { ReceiptPanel } from "./components/ReceiptPanel";
import "./styles.css";

type ReceiptData = { receipt: SettlementReceipt; localHash: string; onchainHash: string; verified: boolean };

export default function App() {
  const [config, setConfig] = useState<DashboardConfig>(); const [configError, setConfigError] = useState("");
  const [account, setAccount] = useState<Address>(); const [wallet, setWallet] = useState<WalletClient>();
  const [terms, setTerms] = useState<JobTerms>(); const [jobId, setJobId] = useState<Hash>(); const [state, setState] = useState(-1);
  const [assignmentAccepted, setAssignmentAccepted] = useState(false);
  const [busy, setBusy] = useState(""); const [error, setError] = useState(""); const [serviceStatus, setServiceStatus] = useState("Checking...");
  const [hashes, setHashes] = useState<Record<string,string>>({}); const [receipt, setReceipt] = useState<ReceiptData>();
  const api = useMemo(() => config ? createServiceApi(config) : undefined, [config]);

  useEffect(() => { try { const c = loadDashboardConfig(); setConfig(c); setTerms(demoTerms(c)); } catch (e) { setConfigError((e as Error).message); } }, []);
  useEffect(() => { if (api) api.health().then(() => setServiceStatus("Online and ready")).catch(() => setServiceStatus("Offline or not deployed")); }, [api]);

  async function run(label: string, fn: () => Promise<void>) { setBusy(label); setError(""); try { await fn(); } catch (e) { setError((e as Error).message); } finally { setBusy(""); } }
  async function refresh(id = jobId) { if (!config || !id) return; const status = await readJob(config, id); setState(Number(status.job.state)); setAssignmentAccepted(status.assignmentAccepted); if (Number(status.job.state) === 8) setReceipt(await readReceipt(config, id)); }
  async function connect() { if (!config) return; await run("connect", async () => { const connected = await connectWallet(config); setAccount(connected.account); setWallet(connected.walletClient); }); }
  async function create() { if (!config || !api || !account || !wallet || !terms) return; await run("create", async () => { const intent = await signCreateIntent(wallet, config, account, terms); const result = await api.create({ terms, client: account, ...intent }); setJobId(result.jobId!); setState(0); }); }
  async function assign() { if (!config || !wallet || !jobId) return; await run("assign", async () => { const hash = await clientWrite(wallet, config, "assignDirect", [jobId, config.serviceWallet, moduleSet(config)]); setHashes(h => ({...h, assign: hash})); await refresh(); }); }
  async function fund() { if (!config || !wallet || !jobId || !terms) return; await run("fund", async () => { await approveFunding(wallet, config, terms.paymentAmount + terms.clientBond); const hash = await clientWrite(wallet, config, "fundJob", [jobId]); setHashes(h => ({...h, fund: hash})); await refresh(); }); }
  async function serviceAction(action: "accept"|"start"|"submit"|"verify") { if (!api || !jobId) return; await run(action, async () => { const result = await api.action(jobId, action); setHashes(h => ({...h, [action]: result.transactionHash!})); await refresh(); }); }
  async function settle() { if (!config || !wallet || !jobId) return; await run("settle", async () => { const hash = await clientWrite(wallet, config, "acceptResult", [jobId]); setHashes(h => ({...h, settle: hash})); await refresh(); }); }

  if (configError) return <main className="setup"><h1>Dashboard configuration required</h1><p>{configError}</p><code>Deploy Atlantic first, then populate the VITE_* public address variables.</code></main>;
  if (!config || !terms) return <main className="setup"><h1>Loading Atlantic workspace...</h1></main>;
  const progress = state < 0 ? 0 : state === 0 ? 1 : state === 2 ? 2 : state === 3 ? (assignmentAccepted ? 4 : 3) : state === 4 ? 5 : state === 5 ? 6 : state === 6 ? 7 : state === 8 ? 8 : Math.min(state, 8);
  return <div className="app"><Header account={account} onConnect={connect}/><main>
    <div className="intro"><div><h1>Execute a real escrow lifecycle.</h1><p>MetaMask controls the client. A dedicated service wallet relays and performs worker actions on Pharos Atlantic.</p></div><div className="job-state"><span>Current job</span><strong>{jobId ? states[state] : "Not created"}</strong><code>{jobId ? `${jobId.slice(0, 16)}...${jobId.slice(-8)}` : "Waiting for signed intent"}</code></div></div>
    {error && <div className="error"><strong>Action failed</strong><span>{error}</span></div>}
    <div className="workspace"><JobForm terms={terms} disabled={!account || !!busy} canCreate={!jobId} canAssign={state === 0 || state === 1} canFund={state === 2} onChange={setTerms} onCreate={create} onAssign={assign} onFund={fund}/><LifecycleTimeline progress={progress} busy={busy} hashes={hashes} onService={serviceAction} onSettle={settle}/><NetworkRail config={config} serviceStatus={serviceStatus}/></div>
    <ReceiptPanel data={receipt}/>
  </main></div>;
}
