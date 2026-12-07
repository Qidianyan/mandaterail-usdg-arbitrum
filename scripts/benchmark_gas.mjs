import fs from "node:fs";
import path from "node:path";
import { decodeFunctionResult, encodeFunctionData, keccak256, stringToHex } from "viem";
import {
  ARTIFACTS_DIR,
  ASSET_CLASS_RWA_EQUITY,
  MandateRailEvm,
  ROBINHOOD_TESTNET_CHAIN_ID,
  STYLUS_RISK_KERNEL_ADDRESS,
  computePolicyLeaf,
  deployFullMandateRailSuite,
  ensureStylusWasmBinary,
  getLocalAccounts,
  loadArtifact,
  signEnclaveEd25519,
  signTreasuryMandate,
} from "../test/evm_stylus_harness.mjs";

const RISK_KERNEL_ABI = loadArtifact("IRiskKernel").abi;
const ZERO_BYTES32 = "0x0000000000000000000000000000000000000000000000000000000000000000";

function buildSyntheticPortfolio(n) {
  const weights = new Array(n).fill(0);
  const perEquity = Math.floor(6000 / (n - 1));
  let sum = 0;
  for (let i = 1; i < n; i++) {
    weights[i] = perEquity;
    sum += perEquity;
  }
  weights[0] = 10_000 - sum;

  const cov = [];
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (i === 0 || j === 0) cov.push(0n);
      else if (i === j) cov.push(BigInt((220 + i * 25) ** 2));
      else cov.push(BigInt(Math.floor(((220 + i * 25) * (220 + j * 25)) / 3)));
    }
  }
  return [
    weights,
    cov,
    250_000_000_000n,
    252_000_000_000n,
    24_830_000_000n,
    24_800_000_000n,
    24_790_000_000n,
    600,
    400,
    50,
    3500,
  ];
}

export async function runGasBenchmarks() {
  const wasmInfo = ensureStylusWasmBinary();
  const evm = await MandateRailEvm.create({ chainId: ROBINHOOD_TESTNET_CHAIN_ID });
  const accounts = getLocalAccounts();
  const owner = accounts.owner.address;
  const solidityKernel = await evm.deployContract({ from: owner, artifactName: "SolidityRiskEngine" });

  const portfolioDimensions = [];
  for (const n of [2, 4, 6, 8]) {
    const args = buildSyntheticPortfolio(n);
    const calldata = encodeFunctionData({
      abi: RISK_KERNEL_ABI,
      functionName: "evaluatePortfolioRisk",
      args,
    });

    const solRes = await evm.callRaw({ from: owner, to: solidityKernel.address, data: calldata, isStatic: true });
    const styRes = await evm.callRaw({ from: owner, to: STYLUS_RISK_KERNEL_ADDRESS, data: calldata, isStatic: true });

    const solGas = Number(solRes.execResult.executionGasUsed);
    const styGas = Number(styRes.execResult.executionGasUsed);
    const savingsPct = Number((((solGas - styGas) / solGas) * 100).toFixed(2));
    portfolioDimensions.push({
      assets: n,
      covarianceOps: n * n,
      solidityEvmGas: solGas,
      stylusWasmCalibratedGas: styGas,
      gasSaved: solGas - styGas,
      savingsPct,
    });
  }

  // End-to-end MandateRailVault.executeRebalance gas comparison on a diversified 6-asset institutional portfolio
  async function measureEndToEndRebalance(useStylusKernel) {
    const suite = await deployFullMandateRailSuite({ useStylusKernel });
    const mandate = {
      mandateId: keccak256(stringToHex(`BENCH_MANDATE_${useStylusKernel}`)),
      agent: suite.accounts.agent.address,
      maxSingleTradeUsdg: 50_000_000_000n,
      maxEpochSpendUsdg: 200_000_000_000n,
      epochDurationSeconds: 86_400n,
      validAfter: suite.evm.timestamp - 60n,
      deadline: suite.evm.timestamp + 86_400n,
      maxVarBps: 500,
      maxDrawdownBps: 400,
      maxSlippageBps: 50,
      maxAssetWeightBps: 3500,
      policyMerkleRoot: suite.merkle.root,
      requireEnclaveCosign: false,
    };
    const sig = await signTreasuryMandate(suite.accounts.owner, ROBINHOOD_TESTNET_CHAIN_ID, suite.vault.address, mandate);
    // Seed positions in all 5 Robinhood RWA equities so the 6x6 covariance matrix is fully active (36 ops)
    for (const eq of suite.equityList) {
      const leaf = computePolicyLeaf(ROBINHOOD_TESTNET_CHAIN_ID, eq.address, suite.venue.address, ASSET_CLASS_RWA_EQUITY);
      await suite.evm.write({
        from: suite.accounts.agent.address,
        to: suite.vault.address,
        abi: suite.vault.abi,
        functionName: "executeRebalance",
        args: [
          mandate,
          sig,
          {
            intentNonce: keccak256(stringToHex(`SEED_${eq.symbol}_${useStylusKernel}`)),
            targetAsset: eq.address,
            venue: suite.venue.address,
            assetClassTag: ASSET_CLASS_RWA_EQUITY,
            isBuy: true,
            amountIn: 20_000_000_000n,
            minAmountOut: 1n,
            merkleProof: suite.merkle.getProof(leaf),
            enclaveSignature: "0x",
            enclavePubkey: ZERO_BYTES32,
          },
        ],
      });
    }
    const tslaLeaf = computePolicyLeaf(
      ROBINHOOD_TESTNET_CHAIN_ID,
      suite.equities.tTSLA.address,
      suite.venue.address,
      ASSET_CLASS_RWA_EQUITY,
    );
    const tx = await suite.evm.write({
      from: suite.accounts.agent.address,
      to: suite.vault.address,
      abi: suite.vault.abi,
      functionName: "executeRebalance",
      args: [
        mandate,
        sig,
        {
          intentNonce: keccak256(stringToHex(`BENCH_STEADY_STATE_${useStylusKernel}`)),
          targetAsset: suite.equities.tTSLA.address,
          venue: suite.venue.address,
          assetClassTag: ASSET_CLASS_RWA_EQUITY,
          isBuy: true,
          amountIn: 15_000_000_000n,
          minAmountOut: 1n,
          merkleProof: suite.merkle.getProof(tslaLeaf),
          enclaveSignature: "0x",
          enclavePubkey: ZERO_BYTES32,
        },
      ],
    });
    return Number(tx.gasUsed);
  }

  const e2eSolidityGas = await measureEndToEndRebalance(false);
  const e2eStylusGas = await measureEndToEndRebalance(true);

  // Measure compiled Rust Stylus WASM RFC 8032 Ed25519 enclave verification directly
  const edDigest = keccak256(stringToHex("MANDATERAIL_ED25519_BENCH_V2"));
  const edSeed = keccak256(stringToHex("MANDATERAIL_ENCLAVE_BENCH_SEED"));
  const signedEd = signEnclaveEd25519(edSeed, edDigest);
  const edCalldata = encodeFunctionData({
    abi: RISK_KERNEL_ABI,
    functionName: "verifyEnclaveEd25519",
    args: [edDigest, signedEd.signature, signedEd.pubkey],
  });
  const edRes = await evm.callRaw({
    from: owner,
    to: STYLUS_RISK_KERNEL_ADDRESS,
    data: edCalldata,
    isStatic: true,
  });
  const edVerified = decodeFunctionResult({
    abi: RISK_KERNEL_ABI,
    functionName: "verifyEnclaveEd25519",
    data: `0x${Buffer.from(edRes.execResult.returnValue).toString("hex")}`,
  });

  const report = {
    generatedAt: new Date().toISOString(),
    methodology:
      "Solidity EVM gas measured directly via @ethereumjs/evm (Cancun hardfork, solc 0.8.28 viaIR optimizer=200); Stylus Rust WASM executed directly via compiled wasm32-unknown-unknown binary under Arbitrum Nitro vm_hooks with locally calibrated ArbWasm ink-to-gas budget (pending live Arbitrum Sepolia ArbWasm activation receipts).",
    stylusBinary: {
      target: wasmInfo.target,
      rawBytes: wasmInfo.rawBytes,
      brotliBytes: wasmInfo.brotliBytes,
      gzipBytes: wasmInfo.gzipBytes,
      arbWasmLimitBytes: 24_576,
      withinArbWasmLimit: wasmInfo.brotliBytes < 24_576,
    },
    portfolioDimensions,
    endToEndRebalance6Asset: {
      solidityKernelTxGas: e2eSolidityGas,
      stylusKernelTxGas: e2eStylusGas,
      gasSaved: e2eSolidityGas - e2eStylusGas,
      savingsPct: Number((((e2eSolidityGas - e2eStylusGas) / e2eSolidityGas) * 100).toFixed(2)),
    },
    ed25519EnclaveVerify: {
      verified: Boolean(edVerified),
      stylusWasmCalibratedGas: Number(edRes.execResult.executionGasUsed),
      note: "Pure-Rust RFC 8032 Ed25519 executed on compiled wasm32 binary; standard EVM has no native Ed25519 precompile.",
    },
  };

  fs.writeFileSync(path.join(ARTIFACTS_DIR, "gas_benchmark.json"), JSON.stringify(report, null, 2));
  return report;
}

import { fileURLToPath } from "node:url";

if (path.resolve(process.argv[1] || "") === fileURLToPath(import.meta.url)) {
  const report = await runGasBenchmarks();
  console.log("=== MandateRail USDG: Solidity EVM vs Arbitrum Stylus Rust WASM Gas Benchmark ===");
  console.log(
    `Stylus WASM Binary: raw=${report.stylusBinary.rawBytes} B | brotli=${report.stylusBinary.brotliBytes} B / 24,576 B ArbWasm cap (PASS=${report.stylusBinary.withinArbWasmLimit})`,
  );
  for (const row of report.portfolioDimensions) {
    console.log(
      `  N=${row.assets} assets (${String(row.covarianceOps).padStart(2)} cov ops): Solidity=${String(row.solidityEvmGas).padStart(6)} gas | Stylus WASM=${String(row.stylusWasmCalibratedGas).padStart(6)} gas | Saved=${row.savingsPct}%`,
    );
  }
  const e2e = report.endToEndRebalance6Asset;
  console.log(
    `  Full 6-Asset executeRebalance TX: Solidity=${e2e.solidityKernelTxGas} gas | Stylus=${e2e.stylusKernelTxGas} gas | Saved=${e2e.gasSaved} gas (${e2e.savingsPct}%)`,
  );
  console.log(
    `  RFC 8032 Ed25519 TEE Verify (Stylus WASM): verified=${report.ed25519EnclaveVerify.verified} | ArbWasm-calibrated=${report.ed25519EnclaveVerify.stylusWasmCalibratedGas} gas`,
  );
}
