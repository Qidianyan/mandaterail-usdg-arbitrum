# syntax=docker/dockerfile:1
# MandateRail USDG — Production Multi-Stage Docker Image
# Builds:
#   1. Arbitrum Stylus Rust WASM Risk-Kernel (wasm32-unknown-unknown, zero crates)
#   2. Solidity 0.8.28 (viaIR) contract artifacts (14 contracts & interfaces)
#   3. Swiss Clearing Desk UI (Vite + React + TypeScript + viem, zero hardcoded localhost)
#   4. Slim non-root Node 22 runtime serving UI + JSON-RPC (/rpc) + /healthz on one HTTPS origin

FROM rust:1.85-slim AS stylus-builder
WORKDIR /build
RUN rustup target add wasm32-unknown-unknown
COPY stylus_risk_kernel/Cargo.toml stylus_risk_kernel/Cargo.lock ./stylus_risk_kernel/
COPY stylus_risk_kernel/src ./stylus_risk_kernel/src
RUN CARGO_BUILD_JOBS=2 cargo build \
      --manifest-path stylus_risk_kernel/Cargo.toml \
      --target wasm32-unknown-unknown \
      --release \
      --features stylus-wasm

FROM node:22-slim AS contracts-builder
WORKDIR /build
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY contracts ./contracts
COPY scripts/compile.mjs ./scripts/compile.mjs
COPY artifacts/gas_benchmark.json ./artifacts/gas_benchmark.json
RUN npm run compile

FROM node:22-slim AS frontend-builder
WORKDIR /build/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/index.html frontend/tsconfig.json frontend/vite.config.ts ./
COPY frontend/src ./src
RUN npm run build

FROM node:22-slim AS runtime
WORKDIR /app

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=8545 \
    OMP_NUM_THREADS=1 \
    MANDATERAIL_STATIC_DIR=/app/frontend/dist

RUN useradd --create-home --shell /usr/sbin/nologin mandaterail

COPY package.json package-lock.json README.md LICENSE ./
RUN npm ci --omit=dev --no-audit --no-fund

COPY contracts ./contracts
COPY scripts ./scripts
COPY test/evm_stylus_harness.mjs ./test/evm_stylus_harness.mjs
COPY --from=contracts-builder /build/artifacts ./artifacts
COPY --from=stylus-builder \
     /build/stylus_risk_kernel/target/wasm32-unknown-unknown/release/mandate_rail_stylus_kernel.wasm \
     ./stylus_risk_kernel/target/wasm32-unknown-unknown/release/mandate_rail_stylus_kernel.wasm
COPY --from=frontend-builder /build/frontend/dist ./frontend/dist

RUN chown -R mandaterail:mandaterail /app

USER mandaterail
EXPOSE 8545

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "const port = process.env.PORT || '8545'; fetch('http://127.0.0.1:' + port + '/healthz').then((r) => { if (!r.ok) process.exit(1); }).catch(() => process.exit(1));"

CMD ["node", "scripts/local_evm_node.mjs"]
