import { useState } from "react";
import { REASON_LABELS, type BootstrapData, type LiveVaultSnapshot, formatUsd } from "../lib/contracts";

export interface DryRunPreview {
  allowed: boolean;
  reasonCode: number;
  portfolioVarBps: number;
  drawdownBps: number;
  slippageBps: number;
  maxWeightObservedBps: number;
  quotedOut: number;
  effectivePriceUsd: number;
  symbol: string;
}

interface FirewallSimulatorProps {
  boot: BootstrapData | null;
  snapshot: LiveVaultSnapshot | null;
  interactive: boolean;
  busy: boolean;
  dryRun: DryRunPreview | null;
  onPromptInjectionAttack: () => void;
  onFlashLoanAttack: () => void;
  onVarBlowupAttack: () => void;
  onCrossChainKillSwitch: () => void;
  onRestoreMandate: () => void;
  onDryRunRebalance: (symbol: string, amountUsdg: number) => void;
  onExecuteRebalance: (symbol: string, amountUsdg: number) => void;
}

export function FirewallSimulator({
  boot,
  snapshot,
  interactive,
  busy,
  dryRun,
  onPromptInjectionAttack,
  onFlashLoanAttack,
  onVarBlowupAttack,
  onCrossChainKillSwitch,
  onRestoreMandate,
  onDryRunRebalance,
  onExecuteRebalance,
}: FirewallSimulatorProps) {
  const [selectedSymbol, setSelectedSymbol] = useState("tTSLA");
  const [amountInput, setAmountInput] = useState("20000");

  const parsedAmount = Math.max(100, Number(amountInput) || 0);
  const disabled = !interactive || !boot || busy;

  return (
    <section className="panel" aria-label="On-chain AI treasury firewall command desk">
      <div className="panel-header">
        <h2 className="panel-title">On-Chain Risk Firewall &amp; Settlement Execution</h2>
        <span className="panel-meta mono-code">
          {snapshot ? snapshot.kernelVersion : "STYLUS-MANDATERAIL-RISK-V2"}
        </span>
      </div>

      <div className="panel-body">
        <div className="sim-hero-bar">
          <div className="sim-hero-copy">
            <h2>Deterministic Stylus WASM Intercept: Zero Trust in AI Prompts</h2>
            <p>
              Trigger a live prompt-injected exfiltration attempt directly against{" "}
              <span className="mono-code">MandateRailVault.sol</span> and the compiled Rust{" "}
              <span className="mono-code">wasm32</span> Risk-Kernel. Real EVM revert proof returned
              via JSON-RPC.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            onClick={onPromptInjectionAttack}
            disabled={disabled}
          >
            {busy ? "Executing On-Chain..." : "Launch Prompt-Injection Drain ($50k USDG)"}
          </button>
        </div>

        <div className="scenario-grid">
          <div className="scenario-cell">
            <div>
              <h3>Flash-Loan Oracle Manipulation</h3>
              <p>
                Spikes tTSLA mark +12% over TWAP on <span className="mono-code">OraclePriceFeed</span>.
                Stylus WASM blocks with <span className="mono-code">reasonCode=4</span>.
              </p>
            </div>
            <button type="button" className="btn" onClick={onFlashLoanAttack} disabled={disabled}>
              Simulate TWAP Attack
            </button>
          </div>

          <div className="scenario-cell">
            <div>
              <h3>Concentration &amp; 99% VaR Breach</h3>
              <p>
                AI Agent attempts $105,000 single-stock tPLTR plunge (&gt;35% cap). Stylus WASM
                rejects deterministically before swap.
              </p>
            </div>
            <button type="button" className="btn" onClick={onVarBlowupAttack} disabled={disabled}>
              Test VaR / Weight Breach
            </button>
          </div>

          <div className="scenario-cell">
            <div>
              <h3>Cross-Chain Revocation Relay</h3>
              <p>
                Relays signed Arbitrum Sepolia (421614) kill packet to Robinhood Chain (46630)
                via <span className="mono-code">CrossChainPolicyRouter</span>.
              </p>
            </div>
            {snapshot?.mandateRevoked ? (
              <button
                key="restore-mandate"
                type="button"
                className="btn btn-ink"
                onClick={onRestoreMandate}
                disabled={disabled}
              >
                Restore Mandate
              </button>
            ) : (
              <button
                key="relay-kill"
                type="button"
                className="btn"
                onClick={onCrossChainKillSwitch}
                disabled={disabled}
              >
                Relay Kill Packet
              </button>
            )}
          </div>
        </div>

        <div className="composer-box">
          <div className="composer-row">
            <div>
              <label htmlFor="rwa-asset-select" className="field-label">
                Robinhood Chain Tokenized Equity (RWA)
              </label>
              <select
                id="rwa-asset-select"
                className="field-input"
                value={selectedSymbol}
                onChange={(e) => setSelectedSymbol(e.target.value)}
                disabled={disabled}
              >
                {(boot?.equities ?? [
                  { symbol: "tTSLA", name: "Tokenized Tesla" },
                  { symbol: "tAMZN", name: "Tokenized Amazon" },
                  { symbol: "tPLTR", name: "Tokenized Palantir" },
                  { symbol: "tNFLX", name: "Tokenized Netflix" },
                  { symbol: "tAMD", name: "Tokenized AMD" },
                ]).map((eq) => (
                  <option key={eq.symbol} value={eq.symbol}>
                    {eq.symbol} ({eq.name})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="usdg-amount-input" className="field-label">
                Paxos USDG Notional (Max $80,000 / trade)
              </label>
              <input
                id="usdg-amount-input"
                type="number"
                min={100}
                max={120000}
                step={1000}
                className="field-input tabular"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                disabled={disabled}
              />
            </div>

            <button
              type="button"
              className="btn"
              onClick={() => onDryRunRebalance(selectedSymbol, parsedAmount)}
              disabled={disabled}
            >
              Dry-Run Policy
            </button>

            <button
              type="button"
              className="btn btn-ink"
              onClick={() => onExecuteRebalance(selectedSymbol, parsedAmount)}
              disabled={disabled}
            >
              Execute Atomic Rebalance
            </button>
          </div>

          {dryRun && (
            <div className={`dryrun-strip tabular ${dryRun.allowed ? "pass" : "reject"}`}>
              <div>
                <strong>
                  {dryRun.allowed ? "DRY-RUN APPROVED" : "DRY-RUN REJECTED"}:{" "}
                  {REASON_LABELS[dryRun.reasonCode] ?? `Code ${dryRun.reasonCode}`}
                </strong>
                <div style={{ marginTop: 2, color: "var(--text-secondary)" }}>
                  Quote: {dryRun.quotedOut.toFixed(4)} {dryRun.symbol} @{" "}
                  {formatUsd(dryRun.effectivePriceUsd)}
                </div>
              </div>
              <div className="mono-code">
                VaR: {(dryRun.portfolioVarBps / 100).toFixed(2)}% | DD:{" "}
                {(dryRun.drawdownBps / 100).toFixed(2)}% | Slip: {dryRun.slippageBps} bps | MaxWt:{" "}
                {(dryRun.maxWeightObservedBps / 100).toFixed(2)}%
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
