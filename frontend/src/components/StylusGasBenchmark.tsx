import { BENCHMARK_SNAPSHOT } from "../lib/contracts";

export function StylusGasBenchmark() {
  const maxGas = Math.max(
    ...BENCHMARK_SNAPSHOT.portfolioDimensions.map((d) => d.solidityEvmGas),
  );
  const bin = BENCHMARK_SNAPSHOT.stylusBinary;
  const e2e = BENCHMARK_SNAPSHOT.endToEndRebalance6Asset;

  return (
    <section className="panel" aria-label="Solidity EVM versus Arbitrum Stylus Rust WASM gas benchmark">
      <div className="panel-header">
        <h2 className="panel-title">Solidity EVM vs. Stylus Rust WASM Gas Benchmark</h2>
        <span className="panel-meta tabular">
          Brotli: {bin.brotliBytes.toLocaleString()} / {bin.arbWasmLimitBytes.toLocaleString()} B
        </span>
      </div>

      <div className="panel-body tabular">
        {BENCHMARK_SNAPSHOT.portfolioDimensions.map((row) => {
          const solW = (row.solidityEvmGas / maxGas) * 100;
          const styW = (row.stylusWasmCalibratedGas / maxGas) * 100;
          return (
            <div key={row.assets} className="bench-row">
              <div className="bench-label">
                <span>
                  <strong>{row.assets}-Asset Portfolio</strong> ({row.covarianceOps} covariance ops)
                </span>
                <span style={{ color: "var(--status-ok)", fontWeight: 700 }}>
                  -{row.savingsPct.toFixed(1)}% compute gas
                </span>
              </div>
              <div className="bench-bars">
                <div className="bench-bar-line">
                  <span style={{ width: 78 }}>Solidity EVM</span>
                  <div className="bench-bar-track">
                    <div className="bench-bar-sol" style={{ width: `${solW}%` }} />
                  </div>
                  <span style={{ width: 64, textAlign: "right" }}>
                    {row.solidityEvmGas.toLocaleString()}
                  </span>
                </div>
                <div className="bench-bar-line">
                  <span style={{ width: 78, color: "var(--text-primary)", fontWeight: 600 }}>
                    Stylus WASM
                  </span>
                  <div className="bench-bar-track">
                    <div className="bench-bar-stylus" style={{ width: `${styW}%` }} />
                  </div>
                  <span
                    style={{
                      width: 64,
                      textAlign: "right",
                      color: "var(--accent-primary)",
                      fontWeight: 700,
                    }}
                  >
                    {row.stylusWasmCalibratedGas.toLocaleString()}
                  </span>
                </div>
              </div>
            </div>
          );
        })}

        <div className="bench-footnote">
          <span>
            Full 6-Asset Rebalance TX: {e2e.solidityKernelTxGas.toLocaleString()} →{" "}
            <strong>{e2e.stylusKernelTxGas.toLocaleString()} gas</strong> (-{e2e.savingsPct}%)
          </span>
          <span>Raw WASM: {bin.rawBytes.toLocaleString()} B · 1:1 ABI Parity Verified (2,500 fuzz)</span>
        </div>
      </div>
    </section>
  );
}
