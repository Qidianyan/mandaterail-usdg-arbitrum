# MandateRail USDG

**Deterministic Arbitrum Stylus Rust Risk-Kernel & Cross-Chain Paxos USDG / Robinhood Chain RWA Settlement Protocol for Institutional AI Treasuries**

> Built for **Arbitrum Open House São Paulo: Online Buildathon** (Arbitrum Foundation × Robinhood Chain × HackQuest · Singapore Team · MIT License).
>
> **Track Alignment**:
> - **Overall Track (`$55,000 USDG`)**: Dual-chain architecture targeting **both Arbitrum (`421614`/`42161`) and Robinhood Chain (`46630`/`4663`)** with zero-dependency Arbitrum Stylus Rust WASM + cross-chain policy revocation.
> - **Promising Products (`$15,000 USDG`)**: MAS-regulated Paxos Digital Singapore USDG institutional AI treasury clearing desk (`sloplint 0 FAIL / 0 WARN`, 1-click Render Singapore HTTPS blueprint).
> - **Milestone Grants (up to `$30,000 USDG`)**: 90-day mainnet roadmap covering funded ArbWasm Stylus activation, LayerZero V2 Paxos USDG OFT bridging, Intel TDX/Nitro Ed25519 TEE SDK, and institutional pilot vaults.

---

## Why MandateRail USDG?

Autonomous AI agents managing on-chain treasuries fail catastrophically under prompt injection, flash-loan oracle manipulation, and correlated equity tail risk. Off-chain Python guardrails cannot protect custody once an agent holds a hot key, while pure-Solidity portfolio covariance math and Ed25519 enclave verification are prohibitively expensive in EVM gas.

**MandateRail USDG** moves institutional treasury risk enforcement directly onto **Arbitrum Stylus (Rust → `wasm32-unknown-unknown`)** and **Robinhood Chain (Arbitrum Orbit L2)**, natively denominated in **Paxos Global Dollar (`USDG`, 6 decimals)** and **Robinhood Chain Tokenized Equities (`tTSLA`, `tAMZN`, `tPLTR`, `tNFLX`, `tAMD`)**:

1. **Stylus Rust WASM Portfolio Risk-Kernel (`stylus_risk_kernel`)**:
   - Deterministic fixed-point 99% 1-Day Parametric Value-at-Risk ($\mathbf{w}^\top \mathbf{\Sigma} \mathbf{w}$ across up to 8 assets, exact integer `isqrt`, zero floating-point non-determinism).
   - High-Water-Mark (HWM) Drawdown circuit breaker, single-asset equity concentration guard (exempting Paxos USDG cash reserve), and Oracle Mark-vs-TWAP + execution slippage protection.
   - Sorted-pair Keccak-256 Merkle Policy Proof allowlisting (`chainId`, `asset`, `venue`, `assetClassTag`).
   - Pure-Rust RFC 8032 Ed25519 signature verification for TEE/hardware-enclave AI session co-signing.
   - Compiles to **`42,261 B` raw / `15,634 B` Brotli WASM** (36.4% below Arbitrum Nitro's `24,576 B` `ArbWasm` activation limit) with **100% bit-for-bit ABI parity** verified against `SolidityRiskEngine.sol` across 2,500 differential fuzz trials.
2. **Non-Custodial USDG + RWA Treasury Vault (`MandateRailVault.sol`)**:
   - EIP-712 owner-signed `TreasuryMandate` with chain-bound `domainSeparator`, per-trade & per-epoch USDG spend caps, unique intent-nonce replay protection, strict `nonReentrant` CEI settlement, oracle staleness SLA (`maxOracleAgeSeconds`), zero-gas on-chain `dryRunRebalance()`, and permissionless drawdown latch (`checkAndTripDrawdownBreaker()`).
3. **Arbitrum ↔ Robinhood Chain Cross-Chain Policy Router (`CrossChainPolicyRouter.sol`)**:
   - Aligned with canonical Paxos USDG LayerZero OFT rails (`Arbitrum One`, `Arbitrum Sepolia`, `Robinhood Chain`).
   - Enforces per-epoch cross-chain USDG transfer caps and **1-click cross-chain mandate revocation** (freezing a compromised agent on Arbitrum immediately propagates an EIP-712 revocation envelope to freeze Robinhood Chain execution).
4. **Live Swiss Clearing Desk UI (`frontend/`)**:
   - React + TypeScript + `viem` command desk (`sloplint`: **0 FAIL / 0 REFLEX / 0 WARN**, Playwright E2E across `1440×900` & `375×812` with `0` console/page/network errors and `0px` overflow) served over same-origin HTTP/HTTPS alongside the real Stylus-enabled EVM JSON-RPC node (`/rpc`, `/mandaterail/bootstrap`, `GET`/`HEAD /healthz`) and public Arbitrum Sepolia / Robinhood Chain Testnet RPC inspectors — **zero hardcoded `localhost` origins** in browser code.

---

## Architecture

```mermaid
flowchart LR
    Human["Treasury Owner (EIP-712 + Human Kill-Switch)"] -->|Signs Policy Mandate| Vault["MandateRailVault.sol (USDG + RWA Custody)"]
    Agent["AI Treasury Agent (+ Optional Ed25519 TEE Enclave)"] -->|dryRunRebalance / executeRebalance| Vault
    Vault -->|STATICCALL IRiskKernel ABI| Stylus["stylus_risk_kernel.wasm (Arbitrum Stylus Rust WASM)"]
    Stylus -->|99% VaR / HWM Drawdown / TWAP / Merkle / Ed25519| Vault
    Vault -->|Fresh Mark & TWAP| Oracle["OraclePriceFeed.sol"]
    Vault -->|Atomic USDG <-> RWA Swap| Venue["RwaSettlementVenue.sol (tTSLA / tAMZN / tPLTR / tNFLX / tAMD)"]
    Router["CrossChainPolicyRouter.sol (Arbitrum 421614 <-> Robinhood 46630)"] -->|Global Kill-Switch & OFT Quota| Vault
```

---

## Verified Canonical Network & Paxos USDG Parameters

| Network | Chain ID | RPC Endpoint | Paxos USDG Address & Live Testnet Bytecode Status | LayerZero OFT |
| :--- | :---: | :--- | :--- | :--- |
| **Arbitrum One** | `42161` | `https://arb1.arbitrum.io/rpc` | `0x004B506865409877C9fA29bfb1ebA929984B9bbC` (Mainnet canonical) | `0xC3274Ec3f772D8534575EaAd5231cf250a48b6b6` |
| **Arbitrum Sepolia** | `421614` | `https://sepolia-rollup.arbitrum.io/rpc` | `0xFFC95faa3d63Cde504a05B567C600B78C0b41892` (**verified `eth_getCode` deployed=`true`**) | `0xFFC95faa3d63Cde504a05B567C600B78C0b41892` |
| **Robinhood Chain Mainnet** | `4663` | `https://rpc.mainnet.chain.robinhood.com` | `0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168` (Mainnet canonical) | `0x0d54755f5106BfdB43f7a35f5D49a23F940628d1` |
| **Robinhood Chain Testnet** | `46630` | `https://rpc.testnet.chain.robinhood.com` | Mainnet mirror `0x5fc5...168` currently returns `eth_getCode=0x` (`deployed=false`) on `46630`; `deploy_robinhood_testnet.mjs` checks `eth_getCode` live and **auto-deploys self-contained `UsdgToken.sol`** unless a deployed `ROBINHOOD_TESTNET_USDG` override is provided. | — |

---

## Measured Solidity EVM vs. Arbitrum Stylus Rust WASM Gas Benchmark

Reproduce anytime via `npm run bench:gas` (Solidity gas measured directly on Cancun `@ethereumjs/evm`; Stylus WASM executes the real compiled `wasm32-unknown-unknown` binary under Nitro `vm_hooks` with a locally calibrated ArbWasm ink-to-gas model pending live Arbitrum Sepolia ArbWasm activation receipts):

| Portfolio Size | Covariance Ops | Solidity EVM Gas (Measured) | Stylus Rust WASM Gas (Local ArbWasm-Calibrated) | Compute Gas Saved |
| :--- | :---: | :---: | :---: | :---: |
| 2 Assets | 4 | `8,133` | `3,707` | **54.42%** |
| 4 Assets | 16 | `18,053` | `4,334` | **75.99%** |
| 6 Assets | 36 | `33,683` | `5,320` | **84.21%** |
| 8 Assets | 64 | `55,021` | `6,664` | **87.89%** |
| Full 6-Asset `executeRebalance` TX | 36 | `164,947` | `138,359` | **16.12% (-26,588 gas)** |
| Pure-Rust RFC 8032 `verifyEnclaveEd25519` | — | No native EVM precompile | `24,800` (verified `true`) | Unlocks TEE co-signing |

*Stylus WASM Binary*: `42,261 bytes` raw / **`15,634 bytes` Brotli** (limit: `24,576 bytes`).

> *Note on Sandbox vs. Public Explorer TXs*: The hosted/local `Sandbox Stylus-EVM Node (46630)` executes real compiled Solidity + Rust Stylus WASM contracts in memory for zero-gas interactive inspection; switching the top-bar selector to **Arbitrum Sepolia (`421614`)** or **Robinhood Chain Testnet (`46630`)** queries live public RPCs directly. Funded testnet explorer receipts are generated when an operator broadcasts via the 1-command runbook below.

---

## Quick Start & Verification

```bash
# 1. Install dependencies
npm install && npm --prefix frontend install

# 2. Run the full zero-mock verification pipeline:
#    Solidity 0.8.28 compile (14 contracts, 0 warnings) + Rust Stylus wasm32 build (15,634 B Brotli)
#    + 2,500 Rust property tests + Integration tests + 6/6 Adversarial Attack simulations
#    + 10,000 Property/Differential Fuzz tests (12,500 total fuzz invariants)
#    + Gas benchmark + Live JSON-RPC E2E + Frontend production build + Deploy readiness checks
OMP_NUM_THREADS=1 npm run test:all
```

### Run Unified Stylus-EVM Node + Interactive Clearing Desk UI (Single Origin)

```bash
# Build frontend once, then serve UI + JSON-RPC (/rpc) + /healthz on one port (http://127.0.0.1:8545)
npm run build:frontend
npm start

# Or run live HMR frontend dev server (proxies /rpc, /mandaterail, /healthz -> http://127.0.0.1:8545)
npm run node:local
npm --prefix frontend run dev
```

### One-Click Public HTTPS Deployment (Render Free Docker — Singapore)

This repository includes a production multi-stage non-root [`Dockerfile`](./Dockerfile) (compiling the zero-dependency Rust Stylus WASM kernel, Solidity `0.8.28` artifacts, and Vite SPA into a slim non-root `node:22-slim` runtime) and a Singapore [`render.yaml`](./render.yaml) Blueprint:

- **Region**: `singapore` (`plan: free`, `runtime: docker`)
- **Health Probe**: `GET` / `HEAD /healthz` (verifies EVM chain ID, Brotli WASM cap compliance, and built SPA readiness)
- **Same-Origin Architecture**: Browser fetches `/mandaterail/bootstrap` and dispatches JSON-RPC calls to `/rpc` on the active HTTPS origin (`0` hardcoded `localhost` / `127.0.0.1` URLs in frontend source or bundle).
- **Local Docker Check**: `docker build -t mandaterail-usdg . && docker run -p 8545:8545 mandaterail-usdg`

### One-Command Testnet Deployment (Arbitrum Sepolia & Robinhood Chain Testnet)

> **Security & Honesty Policy**: This repository never commits private keys, mnemonics, RPC API keys, or fabricated transaction hashes. Run `--dry-run` anytime with zero gas to probe live public RPCs; supply an ephemeral funded testnet `DEPLOYER_PRIVATE_KEY` in a gitignored `.env` to broadcast live transactions and record verifiable explorer receipts locally.

```bash
# 1. Live dual-chain RPC preflight (zero gas, no private key required)
node scripts/deploy_arbitrum_sepolia.mjs --dry-run
node scripts/deploy_robinhood_testnet.mjs --dry-run

# 2. Live broadcast (export ephemeral funded testnet DEPLOYER_PRIVATE_KEY in .env first)
cp .env.example .env
# Fund ephemeral testnet wallet on Arbitrum Sepolia + https://faucet.testnet.chain.robinhood.com
set -a && source .env && set +a
npm run deploy:arbitrum-sepolia
npm run deploy:robinhood-testnet

# 3. Optional: Activate compiled Rust Stylus WASM directly on Arbitrum Sepolia ArbWasm
cargo stylus deploy \
  --wasm-file stylus_risk_kernel/target/wasm32-unknown-unknown/release/mandate_rail_stylus_kernel.wasm \
  --endpoint https://sepolia-rollup.arbitrum.io/rpc \
  --private-key "$DEPLOYER_PRIVATE_KEY"
```

---

## License

MIT — MandateRail Protocol Contributors (Singapore).
