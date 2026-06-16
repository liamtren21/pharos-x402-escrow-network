import { useEffect, useMemo, useState } from "react";
import type { JobTerms, SettlementReceipt } from "@pharos-escrow/protocol";
import type { Address, Hash, WalletClient } from "viem";
import { Wallet } from "lucide-react";

import { createServiceApi } from "../api.js";
import { loadDashboardConfig, type DashboardConfig } from "../config.js";
import {
  approveFunding,
  clientWrite,
  demoTerms,
  moduleSet,
  readJob,
  readReceipt,
  signCreateIntent,
  states,
} from "../protocol.js";
import { connectWallet } from "../wallet.js";
import { JobForm } from "./JobForm.js";
import { LifecycleTimeline } from "./LifecycleTimeline.js";
import { NetworkRail } from "./NetworkRail.js";
import { ReceiptPanel } from "./ReceiptPanel.js";

type ReceiptData = {
  receipt: SettlementReceipt;
  localHash: string;
  onchainHash: string;
  verified: boolean;
};

export function getJobStatePresentation(state: number, hasJob: boolean) {
  if (!hasJob) return { label: "Not created", slug: "idle" };
  const label = states[state];
  if (!label) return { label: "Unknown state", slug: "unknown" };
  return {
    label,
    slug: label.toLowerCase().replace(/\s+/g, "-"),
  };
}

export function InteractiveDashboard() {
  const [config, setConfig] = useState<DashboardConfig>();
  const [configError, setConfigError] = useState("");
  const [account, setAccount] = useState<Address>();
  const [wallet, setWallet] = useState<WalletClient>();
  const [terms, setTerms] = useState<JobTerms>();
  const [jobId, setJobId] = useState<Hash>();
  const [state, setState] = useState(-1);
  const [assignmentAccepted, setAssignmentAccepted] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [serviceStatus, setServiceStatus] = useState("Checking...");
  const [hashes, setHashes] = useState<Record<string, string>>({});
  const [receipt, setReceipt] = useState<ReceiptData>();
  const api = useMemo(() => (config ? createServiceApi(config) : undefined), [config]);

  useEffect(() => {
    try {
      const next = loadDashboardConfig();
      setConfig(next);
      setTerms(demoTerms(next));
    } catch (loadError) {
      setConfigError((loadError as Error).message);
    }
  }, []);
  useEffect(() => {
    if (api) {
      api
        .health()
        .then(() => setServiceStatus("Online and ready"))
        .catch(() => setServiceStatus("Offline or not deployed"));
    }
  }, [api]);

  async function run(label: string, action: () => Promise<void>) {
    setBusy(label);
    setError("");
    try {
      await action();
    } catch (actionError) {
      setError((actionError as Error).message);
    } finally {
      setBusy("");
    }
  }
  async function refresh(id = jobId) {
    if (!config || !id) return;
    const status = await readJob(config, id);
    setState(Number(status.job.state));
    setAssignmentAccepted(status.assignmentAccepted);
    if (Number(status.job.state) === 8) setReceipt(await readReceipt(config, id));
  }
  async function connect() {
    if (!config) return;
    await run("connect", async () => {
      const connected = await connectWallet(config);
      setAccount(connected.account);
      setWallet(connected.walletClient);
    });
  }
  async function create() {
    if (!config || !api || !account || !wallet || !terms) return;
    await run("create", async () => {
      const intent = await signCreateIntent(wallet, config, account, terms);
      const result = await api.create({ terms, client: account, ...intent });
      setJobId(result.jobId!);
      setState(0);
    });
  }
  async function assign() {
    if (!config || !wallet || !jobId) return;
    await run("assign", async () => {
      const hash = await clientWrite(wallet, config, "assignDirect", [
        jobId,
        config.serviceWallet,
        moduleSet(config),
      ]);
      setHashes((current) => ({ ...current, assign: hash }));
      await refresh();
    });
  }
  async function fund() {
    if (!config || !wallet || !jobId || !terms) return;
    await run("fund", async () => {
      await approveFunding(wallet, config, terms.paymentAmount + terms.clientBond);
      const hash = await clientWrite(wallet, config, "fundJob", [jobId]);
      setHashes((current) => ({ ...current, fund: hash }));
      await refresh();
    });
  }
  async function serviceAction(action: "accept" | "start" | "submit" | "verify") {
    if (!api || !jobId) return;
    await run(action, async () => {
      const result = await api.action(jobId, action);
      setHashes((current) => ({ ...current, [action]: result.transactionHash! }));
      await refresh();
    });
  }
  async function settle() {
    if (!config || !wallet || !jobId) return;
    await run("settle", async () => {
      const hash = await clientWrite(wallet, config, "acceptResult", [jobId]);
      setHashes((current) => ({ ...current, settle: hash }));
      await refresh();
    });
  }

  if (configError) {
    return (
      <main className="setup">
        <h1>Dashboard configuration required</h1>
        <p>{configError}</p>
        <code>Deploy Atlantic first, then populate the VITE_* public address variables.</code>
      </main>
    );
  }
  if (!config || !terms) {
    return (
      <main className="setup">
        <h1>Loading Atlantic workspace...</h1>
      </main>
    );
  }
  const progress =
    state < 0
      ? 0
      : state === 0
        ? 1
        : state === 2
          ? 2
          : state === 3
            ? assignmentAccepted
              ? 4
              : 3
            : state === 4
              ? 5
              : state === 5
                ? 6
                : state === 6
                  ? 7
                  : state === 8
                    ? 8
                    : Math.min(state, 8);
  const jobStatePresentation = getJobStatePresentation(state, Boolean(jobId));

  return (
    <main
      className="interactive-dashboard"
      data-busy={busy || undefined}
      data-job-state={jobStatePresentation.slug}
    >
      <div className="intro interactive-command-hero">
        <div className="interactive-command-copy">
          <h1>Execute a real escrow lifecycle.</h1>
          <p>
            MetaMask controls the client. A dedicated service wallet relays and
            performs worker actions on Pharos Atlantic.
          </p>
        </div>
        <div className="interactive-summary">
          <button className="connect" type="button" onClick={() => void connect()}>
            <Wallet size={16} />
            {account ? `${account.slice(0, 6)}...${account.slice(-4)}` : "Connect MetaMask"}
          </button>
          <div className="job-state" role="status" aria-live="polite">
            <span>Current job</span>
            <strong>{jobStatePresentation.label}</strong>
            <code>
              {jobId
                ? `${jobId.slice(0, 16)}...${jobId.slice(-8)}`
                : "Waiting for signed intent"}
            </code>
          </div>
        </div>
      </div>
      {error ? (
        <div className="error" role="alert">
          <strong>Action failed</strong>
          <span>{error}</span>
        </div>
      ) : null}
      <div className="interactive-console">
        <aside className="interactive-action-rail" aria-label="Client command rail">
          <JobForm
            terms={terms}
            disabled={!account || !!busy}
            canCreate={!jobId}
            canAssign={state === 0 || state === 1}
            canFund={state === 2}
            onChange={setTerms}
            onCreate={create}
            onAssign={assign}
            onFund={fund}
          />
          <NetworkRail config={config} serviceStatus={serviceStatus} />
        </aside>
        <section className="interactive-route" aria-label="Escrow lifecycle route">
          <LifecycleTimeline
            progress={progress}
            busy={busy}
            hashes={hashes}
            onService={serviceAction}
            onSettle={settle}
          />
        </section>
        <aside className="interactive-evidence-rail" aria-label="Settlement evidence rail">
          <ReceiptPanel data={receipt} />
        </aside>
      </div>
    </main>
  );
}
