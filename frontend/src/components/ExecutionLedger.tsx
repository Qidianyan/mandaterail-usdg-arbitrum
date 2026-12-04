import type { AuditEntry } from "../lib/contracts";

interface ExecutionLedgerProps {
  entries: AuditEntry[];
}

export function ExecutionLedger({ entries }: ExecutionLedgerProps) {
  return (
    <section className="panel" aria-label="Live on-chain execution and revert proof ledger">
      <div className="panel-header">
        <h2 className="panel-title">On-Chain Execution &amp; Revert Proof Audit Ledger</h2>
        <span className="panel-meta tabular">{entries.length} Recorded Events</span>
      </div>

      <div className="panel-body">
        <div className="table-scroll">
          <table className="data-table tabular">
            <thead>
              <tr>
                <th>Time (UTC)</th>
                <th>Intent / Scenario</th>
                <th>Verdict</th>
                <th>Deterministic Proof / Error</th>
                <th className="num-col">Gas</th>
                <th>TX Hash</th>
              </tr>
            </thead>
            <tbody>
              {entries.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ color: "var(--text-muted)", textAlign: "center", padding: "18px 8px" }}>
                    No transactions dispatched yet. Trigger a live prompt-injection attack or atomic RWA rebalance above.
                  </td>
                </tr>
              ) : (
                entries.map((entry) => (
                  <tr key={entry.id}>
                    <td className="mono-code nowrap-code">{entry.timestamp}</td>
                    <td>
                      <strong>{entry.action}</strong>
                      <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{entry.detail}</div>
                    </td>
                    <td>
                      <span
                        className={`verdict-tag ${
                          entry.verdict === "SETTLED"
                            ? "settled"
                            : entry.verdict === "INTERCEPTED"
                            ? "blocked"
                            : "sync"
                        }`}
                      >
                        {entry.verdict === "SETTLED"
                          ? "Settled"
                          : entry.verdict === "INTERCEPTED"
                          ? "Intercepted"
                          : "Synced"}
                      </span>
                    </td>
                    <td className="mono-code">{entry.proofCode}</td>
                    <td className="num-col mono-code nowrap-code">{entry.gasUsed ?? "—"}</td>
                    <td className="mono-code nowrap-code">
                      {entry.txHash
                        ? `${entry.txHash.slice(0, 8)}…${entry.txHash.slice(-4)}`
                        : "REVERTED"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
