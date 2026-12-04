# MandateRail USDG

**Deterministic Arbitrum Stylus Rust Risk-Kernel & Cross-Chain Paxos USDG / Robinhood Chain RWA Settlement Protocol for Institutional AI Treasuries**

> Built for **Arbitrum Open House São Paulo: Online Buildathon** (Arbitrum Foundation × Robinhood Chain × HackQuest · Singapore Team).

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
   - React + TypeScript + `viem` command desk wired directly to a real local Stylus-enabled EVM JSON-RPC node (`scripts/local_evm_node.mjs` running `@ethereumjs/evm` + compiled `mandate_rail_stylus_kernel.wasm`) and public Arbitrum Sepolia / Robinhood Chain Testnet RPC inspectors.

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

| Network | Chain ID | RPC Endpoint | Canonical Paxos USDG | LayerZero OFT |
| :--- | :---: | :--- | :--- | :--- |
| **Arbitrum One** | `42161` | `https://arb1.arbitrum.io/rpc` | `0x004B506865409877C9fA29bfb1ebA929984B9bbC` | `0xC3274Ec3f772D8534575EaAd5231cf250a48b6b6` |
| **Arbitrum Sepolia** | `421614` | `https://sepolia-rollup.arbitrum.io/rpc` | `0xFFC95faa3d63Cde504a05B567C600B78C0b41892` | `0xFFC95faa3d63Cde504a05B567C600B78C0b41892` |
| **Robinhood Chain Mainnet** | `4663` | `https://rpc.mainnet.chain.robinhood.com` | `0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168` | `0x0d54755f5106BfdB43f7a35f5D49a23F940628d1` |
| **Robinhood Chain Testnet** | `46630` | `https://rpc.testnet.chain.robinhood.com` | `0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168` | — |

---

## Measured Solidity EVM vs. Arbitrum Stylus Rust WASM Gas Benchmark

Reproduce anytime via `npm run bench:gas`:

| Portfolio Size | Covariance Ops | Solidity EVM Gas (Measured) | Stylus Rust WASM Gas (ArbWasm-Calibrated) | Compute Gas Saved |
| :--- | :---: | :---: | :---: | :---: |
| 2 Assets | 4 | `8,133` | `3,707` | **54.42%** |
| 4 Assets | 16 | `18,053` | `4,334` | **75.99%** |
| 6 Assets | 36 | `33,683` | `5,320` | **84.21%** |
| 8 Assets | 64 | `55,021` | `6,664` | **87.89%** |
| Full 6-Asset `executeRebalance` TX | 36 | `164,947` | `138,359` | **16.12% (-26,588 gas)** |

*Stylus WASM Binary*: `42,261 bytes` raw / **`15,634 bytes` Brotli** (limit: `24,576 bytes`).

---

## Quick Start & Verification

```bash
# 1. Install dependencies
npm install && npm --prefix frontend install

# 2. Run the full zero-mock verification pipeline:
#    Solidity 0.8.28 compile + Rust Stylus wasm32 build + 2,500 Rust tests
#    + Integration tests + 6 Adversarial Attack simulations + 10,000 Property/Differential Fuzz tests
#    + Gas benchmark + Live JSON-RPC E2E + Frontend production build
npm run test:all
```

### Run Live Local Stylus-EVM Node + Interactive Clearing Desk UI

```bash
# Terminal 1: Start real local EVM + compiled Rust Stylus WASM JSON-RPC node on http://127.0.0.1:8545
npm run node:local

# Terminal 2: Launch Clearing Desk UI on http://127.0.0.1:5173
npm --prefix frontend run dev
```

### One-Command Testnet Deployment (Arbitrum Sepolia & Robinhood Chain Testnet)

```bash
# Dry-run live RPC preflight (zero gas, no private key required)
node scripts/deploy_arbitrum_sepolia.mjs --dry-run
node scripts/deploy_robinhood_testnet.mjs --dry-run

# Live broadcast (export ephemeral funded testnet DEPLOYER_PRIVATE_KEY in .env first)
cp .env.example .env
# Edit .env with ephemeral testnet key funded via Arbitrum Sepolia / faucet.testnet.chain.robinhood.com
set -a && source .env && set +a
npm run deploy:arbitrum-sepolia
npm run deploy:robinhood-testnet
```

---

## License

MIT — MandateRail Protocol Contributors (Singapore).
