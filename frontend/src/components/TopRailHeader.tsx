import { NETWORKS, type LiveVaultSnapshot, type NetworkKey } from "../lib/contracts";

interface TopRailHeaderProps {
  network: NetworkKey;
  onNetworkChange: (next: NetworkKey) => void;
  connected: boolean;
  snapshot: LiveVaultSnapshot | null;
  publicHeadBlock: string | null;
  busy: boolean;
  onTogglePause: () => void;
  onRefresh: () => void;
}

export function TopRailHeader({
  network,
  onNetworkChange,
  connected,
  snapshot,
  publicHeadBlock,
  busy,
  onTogglePause,
  onRefresh,
}: TopRailHeaderProps) {
  const isLocal = network === "local-stylus-evm";
  const isHalted = Boolean(snapshot?.paused || snapshot?.circuitBreakerTripped || snapshot?.mandateRevoked);

  return (
    <header className="rail-header">
      <div className="rail-header-inner">
        <div className="brand-lockup">
          <svg
            className="brand-mark"
            viewBox="0 0 28 28"
            fill="none"
            aria-hidden="true"
          >
            <rect x="1" y="1" width="26" height="26" stroke="#121211" strokeWidth="1.5" />
            <line x1="1" y1="14" x2="27" y2="14" stroke="#D8D8D6" strokeWidth="1" />
            <line x1="14" y1="1" x2="14" y2="27" stroke="#D8D8D6" strokeWidth="1" />
            <rect x="5" y="5" width="7" height="7" fill="#121211" />
            <rect x="16" y="16" width="7" height="7" fill="#C8281E" />
          </svg>
          <div>
            <h1 className="brand-title">MandateRail USDG</h1>
            <p className="brand-subtitle">
              Stylus Rust Risk-Kernel · Paxos USDG &amp; Robinhood Chain RWA Clearing Desk
            </p>
          </div>
        </div>

        <div className="header-controls">
          <label htmlFor="network-select" className="sr-only" style={{ position: "absolute", width: 1, height: 1, overflow: "hidden" }}>
            Select RPC Network
          </label>
          <select
            id="network-select"
            className="network-select"
            value={network}
            onChange={(e) => onNetworkChange(e.target.value as NetworkKey)}
            disabled={busy}
          >
            {(Object.keys(NETWORKS) as NetworkKey[]).map((key) => (
              <option key={key} value={key}>
                {NETWORKS[key].label}
              </option>
            ))}
          </select>

          <div className="telemetry-inline tabular">
            <span>
              <span
                className={`status-dot ${
                  !connected ? "offline" : isHalted ? "halted" : "live"
                }`}
              />
              {!connected
                ? "RPC Offline"
                : isHalted
                ? "Guardrail Engaged"
                : isLocal
                ? "Stylus WASM Live"
                : "Public RPC Live"}
            </span>
            <span>
              Block #{snapshot ? snapshot.blockNumber.toString() : publicHeadBlock ?? "—"}
            </span>
            {snapshot && <span>WASM Calls: {snapshot.stylusCallCount}</span>}
          </div>

          <button type="button" className="btn" onClick={onRefresh} disabled={busy}>
            Sync State
          </button>

          {isLocal && connected && snapshot && (
            <button
              type="button"
              className="btn btn-kill"
              onClick={onTogglePause}
              disabled={busy}
            >
              {snapshot.paused ? "Resume Vault" : "Human Kill-Switch"}
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
