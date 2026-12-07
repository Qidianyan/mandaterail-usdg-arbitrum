import { type LiveVaultSnapshot, formatUsd } from "../lib/contracts";

interface RiskMetricsDeckProps {
  snapshot: LiveVaultSnapshot | null;
}

export function RiskMetricsDeck({ snapshot }: RiskMetricsDeckProps) {
  if (!snapshot) {
    return (
      <section className="panel" aria-label="Treasury portfolio risk telemetry">
        <div className="panel-header">
          <h2 className="panel-title">Live On-Chain Portfolio &amp; Risk Bounds</h2>
          <span className="panel-meta">Awaiting Local Stylus-EVM Node</span>
        </div>
        <div className="panel-body">
          <p style={{ margin: 0, color: "var(--text-muted)", fontSize: "13px" }}>
            Connect to the Stylus-EVM Clearing Node via{" "}
            <span className="mono-code">npm run node:local</span> (or hosted HTTPS service) to
            inspect live Paxos USDG reserves, Robinhood Chain RWA holdings, 99% parametric VaR, and
            HWM drawdown telemetry directly from on-chain state.
          </p>
        </div>
      </section>
    );
  }

  const varPct = Math.min(100, (snapshot.currentVarBps / Math.max(1, snapshot.maxVarBps)) * 100);
  const ddPct = Math.min(
    100,
    (snapshot.currentDrawdownBps / Math.max(1, snapshot.maxDrawdownBps)) * 100,
  );
  const epochPct = Math.min(
    100,
    (snapshot.epochSpendUsdg / Math.max(1, snapshot.maxEpochSpendUsdg)) * 100,
  );

  return (
    <section className="panel" aria-label="Treasury portfolio risk telemetry">
      <div className="panel-header">
        <h2 className="panel-title">Live On-Chain Portfolio &amp; Risk Bounds</h2>
        <span className="panel-meta tabular">
          Executions: {snapshot.totalExecutions} · Vol: {formatUsd(snapshot.totalVolumeUsdg)}
        </span>
      </div>

      <div className="panel-body">
        <div className="nav-headline tabular">
          <div>
            <div style={{ fontSize: "12px", color: "var(--text-muted)", marginBottom: 2 }}>
              Mark-to-Market Treasury NAV (Paxos USDG)
            </div>
            <div className="nav-figure">{formatUsd(snapshot.totalNavUsdg)}</div>
          </div>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: "12px", color: "var(--text-muted)" }}>High-Water-Mark NAV</div>
            <div style={{ fontWeight: 700, fontSize: "15px" }}>{formatUsd(snapshot.peakNavUsdg)}</div>
          </div>
        </div>

        <div className="gauge-list tabular">
          <div>
            <div className="gauge-item-head">
              <span>1-Day 99% Parametric VaR (Stylus WASM)</span>
              <strong>
                {(snapshot.currentVarBps / 100).toFixed(2)}% / {(snapshot.maxVarBps / 100).toFixed(2)}%
              </strong>
            </div>
            <div className="gauge-track">
              <div
                className={`gauge-fill ${varPct > 85 ? "danger" : varPct > 65 ? "warn" : "ok"}`}
                style={{ transform: `scaleX(${Math.max(0.01, varPct / 100)})` }}
              />
            </div>
          </div>

          <div>
            <div className="gauge-item-head">
              <span>High-Water-Mark Drawdown Circuit Breaker</span>
              <strong>
                {(snapshot.currentDrawdownBps / 100).toFixed(2)}% /{" "}
                {(snapshot.maxDrawdownBps / 100).toFixed(2)}%
              </strong>
            </div>
            <div className="gauge-track">
              <div
                className={`gauge-fill ${ddPct > 80 ? "danger" : ddPct > 50 ? "warn" : "ok"}`}
                style={{ transform: `scaleX(${Math.max(0.02, ddPct / 100)})` }}
              />
            </div>
          </div>

          <div>
            <div className="gauge-item-head">
              <span>24h Epoch Spend Cap Utilization</span>
              <strong>
                {formatUsd(snapshot.epochSpendUsdg)} / {formatUsd(snapshot.maxEpochSpendUsdg)}
              </strong>
            </div>
            <div className="gauge-track">
              <div
                className={`gauge-fill ${epochPct > 90 ? "danger" : epochPct > 70 ? "warn" : ""}`}
                style={{ transform: `scaleX(${Math.max(0.01, epochPct / 100)})` }}
              />
            </div>
          </div>
        </div>

        <div className="table-scroll">
          <table className="data-table tabular">
            <thead>
              <tr>
                <th>Asset</th>
                <th className="num-col">Balance</th>
                <th className="num-col">Oracle Mark</th>
                <th className="num-col">Value (USDG)</th>
                <th className="num-col">Weight</th>
              </tr>
            </thead>
            <tbody>
              {snapshot.holdings.map((h) => (
                <tr key={h.address}>
                  <td data-label="Asset">
                    <strong>{h.symbol}</strong>
                  </td>
                  <td data-label="Balance" className="num-col">
                    {h.symbol === "USDG"
                      ? h.balanceFormatted.toLocaleString("en-US", { maximumFractionDigits: 2 })
                      : h.balanceFormatted.toFixed(3)}
                  </td>
                  <td data-label="Oracle Mark" className="num-col">{formatUsd(h.markPriceUsd)}</td>
                  <td data-label="Value (USDG)" className="num-col">{formatUsd(h.valueUsdg)}</td>
                  <td data-label="Weight" className="num-col">{(h.weightBps / 100).toFixed(2)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
