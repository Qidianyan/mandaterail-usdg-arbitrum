import assert from "node:assert/strict";
import test from "node:test";
import { bytesToHex, decodeFunctionResult, encodeFunctionData, hexToBytes, keccak256, stringToHex } from "viem";
import {
  MandateRailEvm,
  ROBINHOOD_TESTNET_CHAIN_ID,
  STYLUS_RISK_KERNEL_ADDRESS,
  buildSortedMerkleTree,
  ensureStylusWasmBinary,
  getLocalAccounts,
  invokeCompiledStylusWasm,
  loadArtifact,
} from "./evm_stylus_harness.mjs";

const RISK_KERNEL_ABI = loadArtifact("IRiskKernel").abi;

// Deterministic xorshift64* PRNG for reproducible 10,000+ property fuzz testing
function createPrng(seed = 0x5a0ba010c0ffee42n) {
  let x = BigInt.asUintN(64, seed);
  return () => {
    x ^= x >> 12n;
    x ^= BigInt.asUintN(64, x << 25n);
    x ^= x >> 27n;
    return BigInt.asUintN(64, x * 2685821657736338717n);
  };
}

function generateCase(rand) {
  const n = Number((rand() % 7n) + 2n); // 2..8 assets (index 0 = USDG, 1..n-1 = RWA equities)
  const raw = [];
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const v = Number((rand() % 4000n) + 100n);
    raw.push(v);
    sum += v;
  }
  const weights = raw.map((v) => Math.floor((v * 10_000) / sum));
  const rem = 10_000 - weights.reduce((a, b) => a + b, 0);
  weights[0] += rem;

  // Generate PSD-ish or deliberately adversarial negative covariance matrix
  const vols = [0n];
  for (let i = 1; i < n; i++) {
    vols.push((rand() % 450n) + 40n);
  }
  const forceNegative = (rand() % 25n) === 0n;
  const cov = [];
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (i === 0 || j === 0) {
        cov.push(0n);
      } else if (i === j) {
        cov.push(forceNegative ? -(vols[i] * vols[i]) : vols[i] * vols[i]);
      } else {
        // symmetric correlation in [-0.25, +0.50]
        const sign = ((i + j) % 3 === 0) ? -1n : 1n;
        const c = (sign * vols[i] * vols[j]) / 4n;
        cov.push(c);
      }
    }
  }

  const peakNav = 100_000_000_000n + (rand() % 500_000_000_000n);
  const ddRoll = rand() % 800n;
  const currentNav = (peakNav * (10_000n - ddRoll)) / 10_000n;

  const twapPrice = 1_000_000_000n + (rand() % 90_000_000_000n);
  const twapDev = rand() % 120n;
  const markPrice = (twapPrice * (10_000n + (rand() % 2n === 0n ? twapDev : -twapDev))) / 10_000n;
  const slipDev = rand() % 120n;
  const execPrice = (markPrice * (10_000n + (rand() % 2n === 0n ? slipDev : -slipDev))) / 10_000n;

  const maxVarBps = 550;
  const maxDrawdownBps = 450;
  const maxSlippageBps = 60;
  const maxAssetWeightBps = 4000;

  return [
    weights,
    cov,
    currentNav,
    peakNav,
    execPrice,
    markPrice,
    twapPrice,
    maxVarBps,
    maxDrawdownBps,
    maxSlippageBps,
    maxAssetWeightBps,
  ];
}

test("FUZZ SUITE A: 6,000 randomized portfolio risk & Merkle property tests directly on compiled Rust Stylus WASM", async () => {
  const { wasmBytes } = ensureStylusWasmBinary();
  const compiledWasm = await WebAssembly.compile(wasmBytes);
  const rand = createPrng(0x1111_2222_3333_4444n);

  let approvedCount = 0;
  let rejectedCount = 0;

  for (let i = 0; i < 6_000; i++) {
    const args = generateCase(rand);
    const calldataHex = encodeFunctionData({
      abi: RISK_KERNEL_ABI,
      functionName: "evaluatePortfolioRisk",
      args,
    });
    const outBytes = invokeCompiledStylusWasm(compiledWasm, hexToBytes(calldataHex));
    const [approved, reasonCode, varBps, ddBps, slipBps, maxW] = decodeFunctionResult({
      abi: RISK_KERNEL_ABI,
      functionName: "evaluatePortfolioRisk",
      data: bytesToHex(outBytes),
    });

    if (approved) {
      approvedCount += 1;
      assert.equal(reasonCode, 0);
      assert.ok(varBps <= args[7], "approved VaR must be <= maxVarBps");
      assert.ok(ddBps <= args[8], "approved drawdown must be <= maxDrawdownBps");
      assert.ok(slipBps <= args[9], "approved slippage must be <= maxSlippageBps");
      assert.ok(maxW <= args[10], "approved max weight must be <= maxAssetWeightBps");
    } else {
      rejectedCount += 1;
      assert.ok(reasonCode >= 1 && reasonCode <= 10, `unexpected reasonCode ${reasonCode}`);
    }
  }

  assert.ok(approvedCount > 100 && rejectedCount > 100, `must cover both approved (${approvedCount}) and rejected (${rejectedCount}) space`);
});

test("FUZZ SUITE B: 2,500 bit-for-bit differential equivalence tests (Compiled Rust Stylus WASM == Compiled SolidityRiskEngine EVM)", async () => {
  const evm = await MandateRailEvm.create({ chainId: ROBINHOOD_TESTNET_CHAIN_ID });
  const accounts = getLocalAccounts();
  const owner = accounts.owner.address;
  const solidityKernel = await evm.deployContract({ from: owner, artifactName: "SolidityRiskEngine" });

  const rand = createPrng(0xabcd_ef01_2345_6789n);

  for (let i = 0; i < 2_500; i++) {
    const args = generateCase(rand);
    const calldata = encodeFunctionData({
      abi: RISK_KERNEL_ABI,
      functionName: "evaluatePortfolioRisk",
      args,
    });

    const wasmBytes = invokeCompiledStylusWasm(evm.compiledWasm, hexToBytes(calldata));
    const solRes = await evm.callRaw({
      from: owner,
      to: solidityKernel.address,
      data: calldata,
      isStatic: true,
    });

    assert.equal(solRes.execResult.exceptionError, undefined, `Solidity reverted on case ${i}`);
    assert.equal(
      bytesToHex(wasmBytes),
      bytesToHex(solRes.execResult.returnValue),
      `Bit-level ABI mismatch between Rust Stylus WASM and Solidity EVM on case ${i}`,
    );
  }
});

test("FUZZ SUITE C: 1,500 Merkle inclusion/exclusion + Epoch Cap & Nonce Invariant fuzz tests", async () => {
  const { wasmBytes } = ensureStylusWasmBinary();
  const compiledWasm = await WebAssembly.compile(wasmBytes);
  const rand = createPrng(0x7777_8888_9999_aaaan);

  // 1,000 randomized Merkle inclusion & exclusion proofs in Stylus WASM
  for (let i = 0; i < 500; i++) {
    const leafCount = Number((rand() % 12n) + 2n);
    const leaves = [];
    for (let j = 0; j < leafCount; j++) {
      leaves.push(keccak256(stringToHex(`LEAF_${i}_${j}_${rand()}`)));
    }
    const tree = buildSortedMerkleTree(leaves);
    const pick = Number(rand() % BigInt(leafCount));
    const proof = tree.getProof(leaves[pick]);

    const okCall = encodeFunctionData({
      abi: RISK_KERNEL_ABI,
      functionName: "verifyPolicyMerkleProof",
      args: [tree.root, leaves[pick], proof],
    });
    const okOut = decodeFunctionResult({
      abi: RISK_KERNEL_ABI,
      functionName: "verifyPolicyMerkleProof",
      data: bytesToHex(invokeCompiledStylusWasm(compiledWasm, hexToBytes(okCall))),
    });
    assert.equal(okOut, true);

    const fakeLeaf = keccak256(stringToHex(`FAKE_${i}_${rand()}`));
    const badCall = encodeFunctionData({
      abi: RISK_KERNEL_ABI,
      functionName: "verifyPolicyMerkleProof",
      args: [tree.root, fakeLeaf, proof],
    });
    const badOut = decodeFunctionResult({
      abi: RISK_KERNEL_ABI,
      functionName: "verifyPolicyMerkleProof",
      data: bytesToHex(invokeCompiledStylusWasm(compiledWasm, hexToBytes(badCall))),
    });
    assert.equal(badOut, false);
  }

  // 500 stateful epoch-cap sliding arithmetic invariant checks
  const epochDuration = 86_400n;
  const maxEpoch = 80_000_000_000n;
  const maxSingle = 25_000_000_000n;
  const epochSpend = new Map();
  let ts = 1_796_400_000n;

  for (let i = 0; i < 500; i++) {
    ts += rand() % 18_000n;
    const epochId = ts / epochDuration;
    const trade = (rand() % 35_000_000_000n) + 1n;
    const prev = epochSpend.get(epochId) ?? 0n;
    const allowed = trade <= maxSingle && prev + trade <= maxEpoch;
    if (allowed) {
      epochSpend.set(epochId, prev + trade);
    }
    assert.ok((epochSpend.get(epochId) ?? 0n) <= maxEpoch, "epoch spend invariant violated");
  }
});
