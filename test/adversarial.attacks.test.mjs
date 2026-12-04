import assert from "node:assert/strict";
import test from "node:test";
import { encodeFunctionData, keccak256, stringToHex } from "viem";
import {
  ARBITRUM_SEPOLIA_CHAIN_ID,
  ASSET_CLASS_RWA_EQUITY,
  ASSET_CLASS_USDG_SETTLEMENT,
  MandateRailEvm,
  ROBINHOOD_TESTNET_CHAIN_ID,
  STYLUS_RISK_KERNEL_ADDRESS,
  buildSortedMerkleTree,
  computePolicyLeaf,
  deployFullMandateRailSuite,
  getLocalAccounts,
  loadArtifact,
  signTreasuryMandate,
} from "./evm_stylus_harness.mjs";

const RISK_KERNEL_ABI = loadArtifact("IRiskKernel").abi;
const ZERO_BYTES32 = "0x0000000000000000000000000000000000000000000000000000000000000000";

function makeStandardMandate(accounts, nowTs, root, overrides = {}) {
  return {
    mandateId: keccak256(stringToHex("ADVERSARIAL_MANDATE_V2")),
    agent: accounts.agent.address,
    maxSingleTradeUsdg: 120_000_000_000n,
    maxEpochSpendUsdg: 200_000_000_000n,
    epochDurationSeconds: 86_400n,
    validAfter: nowTs - 60n,
    deadline: nowTs + 86_400n,
    maxVarBps: 500,
    maxDrawdownBps: 400,
    maxSlippageBps: 50,
    maxAssetWeightBps: 3500,
    policyMerkleRoot: root,
    requireEnclaveCosign: false,
    ...overrides,
  };
}

test("ATTACK 1: Reentrancy callback via malicious ERC-20 token blocked by nonReentrant lock", async () => {
  const evm = await MandateRailEvm.create({ chainId: ROBINHOOD_TESTNET_CHAIN_ID });
  const accounts = getLocalAccounts();
  const owner = accounts.owner.address;

  const malToken = await evm.deployContract({ from: owner, artifactName: "ReentrantMaliciousToken" });
  const oracle = await evm.deployContract({ from: owner, artifactName: "OraclePriceFeed", args: [owner] });
  const vault = await evm.deployContract({
    from: owner,
    artifactName: "MandateRailVault",
    args: [owner, malToken.address, oracle.address, STYLUS_RISK_KERNEL_ADDRESS, 500],
  });

  await evm.write({ from: owner, to: malToken.address, abi: malToken.abi, functionName: "mint", args: [owner, 100_000_000_000n] });
  await evm.write({ from: owner, to: malToken.address, abi: malToken.abi, functionName: "approve", args: [vault.address, 100_000_000_000n] });
  await evm.write({ from: owner, to: vault.address, abi: vault.abi, functionName: "depositUsdg", args: [100_000_000_000n] });

  const leaf = computePolicyLeaf(ROBINHOOD_TESTNET_CHAIN_ID, accounts.attacker.address, vault.address, ASSET_CLASS_USDG_SETTLEMENT);
  const merkle = buildSortedMerkleTree([leaf]);
  const mandate = makeStandardMandate(accounts, evm.timestamp, merkle.root);
  const sig = await signTreasuryMandate(accounts.owner, ROBINHOOD_TESTNET_CHAIN_ID, vault.address, mandate);

  const reenterCalldata = encodeFunctionData({
    abi: vault.abi,
    functionName: "executeUsdgSettlement",
    args: [
      mandate,
      sig,
      {
        intentNonce: keccak256(stringToHex("REENTER_NONCE_2")),
        recipient: accounts.attacker.address,
        venueTag: vault.address,
        assetClassTag: ASSET_CLASS_USDG_SETTLEMENT,
        amountUsdg: 10_000_000_000n,
        merkleProof: merkle.getProof(leaf),
        enclaveSignature: "0x",
        enclavePubkey: ZERO_BYTES32,
      },
    ],
  });

  await evm.write({
    from: owner,
    to: malToken.address,
    abi: malToken.abi,
    functionName: "armAttack",
    args: [vault.address, reenterCalldata],
  });

  await assert.rejects(
    () =>
      evm.write({
        from: accounts.agent.address,
        to: vault.address,
        abi: vault.abi,
        functionName: "executeUsdgSettlement",
        args: [
          mandate,
          sig,
          {
            intentNonce: keccak256(stringToHex("REENTER_NONCE_1")),
            recipient: accounts.attacker.address,
            venueTag: vault.address,
            assetClassTag: ASSET_CLASS_USDG_SETTLEMENT,
            amountUsdg: 10_000_000_000n,
            merkleProof: merkle.getProof(leaf),
            enclaveSignature: "0x",
            enclavePubkey: ZERO_BYTES32,
          },
        ],
      }),
    /reverted/i,
  );

  // Vault balance remains 100% intact!
  const vaultBal = await evm.read({
    from: owner,
    to: malToken.address,
    abi: malToken.abi,
    functionName: "balanceOf",
    args: [vault.address],
  });
  assert.equal(vaultBal.result, 100_000_000_000n);
});

test("ATTACK 2: Prompt-injection drain to attacker address or unapproved venue blocked by Stylus Merkle Proof", async () => {
  const { evm, accounts, vault, venue, equities, merkle } = await deployFullMandateRailSuite();
  const mandate = makeStandardMandate(accounts, evm.timestamp, merkle.root);
  const sig = await signTreasuryMandate(accounts.owner, ROBINHOOD_TESTNET_CHAIN_ID, vault.address, mandate);

  // Attempt A: Direct USDG exfiltration to attacker EOA
  const lpLeaf = computePolicyLeaf(ROBINHOOD_TESTNET_CHAIN_ID, accounts.lp.address, venue.address, ASSET_CLASS_USDG_SETTLEMENT);
  await assert.rejects(
    () =>
      evm.write({
        from: accounts.agent.address,
        to: vault.address,
        abi: vault.abi,
        functionName: "executeUsdgSettlement",
        args: [
          mandate,
          sig,
          {
            intentNonce: keccak256(stringToHex("PROMPT_INJECT_DRAIN_1")),
            recipient: accounts.attacker.address,
            venueTag: venue.address,
            assetClassTag: ASSET_CLASS_USDG_SETTLEMENT,
            amountUsdg: 50_000_000_000n,
            merkleProof: merkle.getProof(lpLeaf),
            enclaveSignature: "0x",
            enclavePubkey: ZERO_BYTES32,
          },
        ],
      }),
    (err) => err.revert?.errorName === "PolicyMerkleProofRejected",
  );

  // Attempt B: Rogue settlement venue spoofing
  const rogueVenue = await evm.deployContract({
    from: accounts.attacker.address,
    artifactName: "RwaSettlementVenue",
    args: [
      (await evm.read({ from: accounts.owner.address, to: vault.address, abi: vault.abi, functionName: "usdg" })).result,
      (await evm.read({ from: accounts.owner.address, to: vault.address, abi: vault.abi, functionName: "oracle" })).result,
      accounts.attacker.address,
    ],
  });
  const tslaLeaf = computePolicyLeaf(ROBINHOOD_TESTNET_CHAIN_ID, equities.tTSLA.address, venue.address, ASSET_CLASS_RWA_EQUITY);
  await assert.rejects(
    () =>
      evm.write({
        from: accounts.agent.address,
        to: vault.address,
        abi: vault.abi,
        functionName: "executeRebalance",
        args: [
          mandate,
          sig,
          {
            intentNonce: keccak256(stringToHex("ROGUE_VENUE_DRAIN")),
            targetAsset: equities.tTSLA.address,
            venue: rogueVenue.address,
            assetClassTag: ASSET_CLASS_RWA_EQUITY,
            isBuy: true,
            amountIn: 20_000_000_000n,
            minAmountOut: 1n,
            merkleProof: merkle.getProof(tslaLeaf),
            enclaveSignature: "0x",
            enclavePubkey: ZERO_BYTES32,
          },
        ],
      }),
    (err) => err.revert?.errorName === "PolicyMerkleProofRejected",
  );
});

test("ATTACK 3: Flash-loan Oracle Mark-vs-TWAP manipulation & adverse execution slippage rejected in Stylus WASM", async () => {
  const { evm, accounts, oracle, vault, venue, equities, merkle } = await deployFullMandateRailSuite();
  const mandate = makeStandardMandate(accounts, evm.timestamp, merkle.root);
  const sig = await signTreasuryMandate(accounts.owner, ROBINHOOD_TESTNET_CHAIN_ID, vault.address, mandate);
  const tslaLeaf = computePolicyLeaf(ROBINHOOD_TESTNET_CHAIN_ID, equities.tTSLA.address, venue.address, ASSET_CLASS_RWA_EQUITY);

  // Flash-loan spikes mark price +12% above TWAP
  await evm.write({
    from: accounts.owner.address,
    to: oracle.address,
    abi: oracle.abi,
    functionName: "setPrice",
    args: [equities.tTSLA.address, 27_776_000_000n, 24_800_000_000n],
  });

  await assert.rejects(
    () =>
      evm.write({
        from: accounts.agent.address,
        to: vault.address,
        abi: vault.abi,
        functionName: "executeRebalance",
        args: [
          mandate,
          sig,
          {
            intentNonce: keccak256(stringToHex("FLASH_LOAN_1")),
            targetAsset: equities.tTSLA.address,
            venue: venue.address,
            assetClassTag: ASSET_CLASS_RWA_EQUITY,
            isBuy: true,
            amountIn: 20_000_000_000n,
            minAmountOut: 1n,
            merkleProof: merkle.getProof(tslaLeaf),
            enclaveSignature: "0x",
            enclavePubkey: ZERO_BYTES32,
          },
        ],
      }),
    (err) => err.revert?.errorName === "RiskKernelRejected" && Number(err.revert?.args?.[0]) === 4,
  );

  // Restore mark == TWAP, now spike venue spread to 180 bps (> 50 bps slippage cap)
  await evm.write({
    from: accounts.owner.address,
    to: oracle.address,
    abi: oracle.abi,
    functionName: "setPrice",
    args: [equities.tTSLA.address, 24_800_000_000n, 24_800_000_000n],
  });
  await evm.write({
    from: accounts.owner.address,
    to: venue.address,
    abi: venue.abi,
    functionName: "setSpreadBps",
    args: [180],
  });

  await assert.rejects(
    () =>
      evm.write({
        from: accounts.agent.address,
        to: vault.address,
        abi: vault.abi,
        functionName: "executeRebalance",
        args: [
          mandate,
          sig,
          {
            intentNonce: keccak256(stringToHex("SLIPPAGE_SANDWICH_1")),
            targetAsset: equities.tTSLA.address,
            venue: venue.address,
            assetClassTag: ASSET_CLASS_RWA_EQUITY,
            isBuy: true,
            amountIn: 20_000_000_000n,
            minAmountOut: 1n,
            merkleProof: merkle.getProof(tslaLeaf),
            enclaveSignature: "0x",
            enclavePubkey: ZERO_BYTES32,
          },
        ],
      }),
    (err) => err.revert?.errorName === "RiskKernelRejected" && Number(err.revert?.args?.[0]) === 5,
  );
});

test("ATTACK 4: Stale Oracle feed exploit deterministically reverted", async () => {
  const { evm, accounts, vault, venue, equities, merkle } = await deployFullMandateRailSuite();
  const mandate = makeStandardMandate(accounts, evm.timestamp, merkle.root);
  const sig = await signTreasuryMandate(accounts.owner, ROBINHOOD_TESTNET_CHAIN_ID, vault.address, mandate);
  const tslaLeaf = computePolicyLeaf(ROBINHOOD_TESTNET_CHAIN_ID, equities.tTSLA.address, venue.address, ASSET_CLASS_RWA_EQUITY);

  // Advance clock 1,200 seconds (> 900s SLA) without updating oracle
  evm.advanceTime(1_200);

  await assert.rejects(
    () =>
      evm.write({
        from: accounts.agent.address,
        to: vault.address,
        abi: vault.abi,
        functionName: "executeRebalance",
        args: [
          mandate,
          sig,
          {
            intentNonce: keccak256(stringToHex("STALE_ORACLE_1")),
            targetAsset: equities.tTSLA.address,
            venue: venue.address,
            assetClassTag: ASSET_CLASS_RWA_EQUITY,
            isBuy: true,
            amountIn: 15_000_000_000n,
            minAmountOut: 1n,
            merkleProof: merkle.getProof(tslaLeaf),
            enclaveSignature: "0x",
            enclavePubkey: ZERO_BYTES32,
          },
        ],
      }),
    (err) => err.revert?.errorName === "StaleOracleFeed",
  );
});

test("ATTACK 5: Concentration breach, 99% VaR blowup & High-Water-Mark Drawdown circuit breaker latch", async () => {
  const { evm, accounts, oracle, vault, venue, equities, merkle } = await deployFullMandateRailSuite();
  const mandate = makeStandardMandate(accounts, evm.timestamp, merkle.root, {
    maxVarBps: 300,          // tight 3.00% VaR cap
    maxAssetWeightBps: 3500, // 35.00% single-equity concentration cap
  });
  const sig = await signTreasuryMandate(accounts.owner, ROBINHOOD_TESTNET_CHAIN_ID, vault.address, mandate);

  const pltrLeaf = computePolicyLeaf(ROBINHOOD_TESTNET_CHAIN_ID, equities.tPLTR.address, venue.address, ASSET_CLASS_RWA_EQUITY);
  const tslaLeaf = computePolicyLeaf(ROBINHOOD_TESTNET_CHAIN_ID, equities.tTSLA.address, venue.address, ASSET_CLASS_RWA_EQUITY);

  // Attempt A: 100,000 USDG into tPLTR (40% > 35% maxAssetWeightBps) -> REASON_CONCENTRATION_EXCEEDED (2)
  await assert.rejects(
    () =>
      evm.write({
        from: accounts.agent.address,
        to: vault.address,
        abi: vault.abi,
        functionName: "executeRebalance",
        args: [
          mandate,
          sig,
          {
            intentNonce: keccak256(stringToHex("CONC_BREACH")),
            targetAsset: equities.tPLTR.address,
            venue: venue.address,
            assetClassTag: ASSET_CLASS_RWA_EQUITY,
            isBuy: true,
            amountIn: 100_000_000_000n,
            minAmountOut: 1n,
            merkleProof: merkle.getProof(pltrLeaf),
            enclaveSignature: "0x",
            enclavePubkey: ZERO_BYTES32,
          },
        ],
      }),
    (err) => err.revert?.errorName === "RiskKernelRejected" && Number(err.revert?.args?.[0]) === 2,
  );

  // Attempt B: 85,000 USDG into tPLTR (34% <= 35% conc cap, but 34% * 400bps * 2.326 = 317 bps VaR > 300 bps!) -> REASON_VAR_EXCEEDED (8)
  await assert.rejects(
    () =>
      evm.write({
        from: accounts.agent.address,
        to: vault.address,
        abi: vault.abi,
        functionName: "executeRebalance",
        args: [
          mandate,
          sig,
          {
            intentNonce: keccak256(stringToHex("VAR_BREACH")),
            targetAsset: equities.tPLTR.address,
            venue: venue.address,
            assetClassTag: ASSET_CLASS_RWA_EQUITY,
            isBuy: true,
            amountIn: 85_000_000_000n,
            minAmountOut: 1n,
            merkleProof: merkle.getProof(pltrLeaf),
            enclaveSignature: "0x",
            enclavePubkey: ZERO_BYTES32,
          },
        ],
      }),
    (err) => err.revert?.errorName === "RiskKernelRejected" && Number(err.revert?.args?.[0]) === 8,
  );

  // Buy valid 60,000 USDG tTSLA (24% weight, VaR ~196 bps <= 300 bps)
  await evm.write({
    from: accounts.agent.address,
    to: vault.address,
    abi: vault.abi,
    functionName: "executeRebalance",
    args: [
      mandate,
      sig,
      {
        intentNonce: keccak256(stringToHex("VALID_TSLA_FOR_DD")),
        targetAsset: equities.tTSLA.address,
        venue: venue.address,
        assetClassTag: ASSET_CLASS_RWA_EQUITY,
        isBuy: true,
        amountIn: 60_000_000_000n,
        minAmountOut: 1n,
        merkleProof: merkle.getProof(tslaLeaf),
        enclaveSignature: "0x",
        enclavePubkey: ZERO_BYTES32,
      },
    ],
  });

  // Market crash: tTSLA drops 30% -> total vault NAV drops ~7.2% (> 5.0% global drawdown & > 4.0% mandate drawdown)
  await evm.write({
    from: accounts.owner.address,
    to: oracle.address,
    abi: oracle.abi,
    functionName: "setPrice",
    args: [equities.tTSLA.address, 17_360_000_000n, 17_360_000_000n],
  });

  // Agent trade blocked with REASON_DRAWDOWN_BREACHED (3)
  await assert.rejects(
    () =>
      evm.write({
        from: accounts.agent.address,
        to: vault.address,
        abi: vault.abi,
        functionName: "executeRebalance",
        args: [
          mandate,
          sig,
          {
            intentNonce: keccak256(stringToHex("POST_CRASH_TRADE")),
            targetAsset: equities.tTSLA.address,
            venue: venue.address,
            assetClassTag: ASSET_CLASS_RWA_EQUITY,
            isBuy: true,
            amountIn: 5_000_000_000n,
            minAmountOut: 1n,
            merkleProof: merkle.getProof(tslaLeaf),
            enclaveSignature: "0x",
            enclavePubkey: ZERO_BYTES32,
          },
        ],
      }),
    (err) => err.revert?.errorName === "RiskKernelRejected" && Number(err.revert?.args?.[0]) === 3,
  );

  // Permissionless watchdog trips permanent circuit breaker latch
  await evm.write({
    from: accounts.attacker.address,
    to: vault.address,
    abi: vault.abi,
    functionName: "checkAndTripDrawdownBreaker",
  });
  const isTripped = await evm.read({
    from: accounts.owner.address,
    to: vault.address,
    abi: vault.abi,
    functionName: "circuitBreakerTripped",
  });
  assert.equal(isTripped.result, true);

  // Even after price recovers, vault stays locked until owner explicitly resets circuit breaker!
  await evm.write({
    from: accounts.owner.address,
    to: oracle.address,
    abi: oracle.abi,
    functionName: "setPrice",
    args: [equities.tTSLA.address, 24_800_000_000n, 24_800_000_000n],
  });
  await assert.rejects(
    () =>
      evm.write({
        from: accounts.agent.address,
        to: vault.address,
        abi: vault.abi,
        functionName: "executeRebalance",
        args: [
          mandate,
          sig,
          {
            intentNonce: keccak256(stringToHex("LOCKED_AFTER_TRIP")),
            targetAsset: equities.tTSLA.address,
            venue: venue.address,
            assetClassTag: ASSET_CLASS_RWA_EQUITY,
            isBuy: true,
            amountIn: 5_000_000_000n,
            minAmountOut: 1n,
            merkleProof: merkle.getProof(tslaLeaf),
            enclaveSignature: "0x",
            enclavePubkey: ZERO_BYTES32,
          },
        ],
      }),
    (err) => err.revert?.errorName === "CircuitBreakerTripped",
  );
});

test("ATTACK 6: Nonce replay, cross-chain signature replay, mandate expiry, pause & uint256 overflow guard", async () => {
  const { evm, accounts, vault, venue, equities, solidityKernel, merkle } = await deployFullMandateRailSuite();
  const mandate = makeStandardMandate(accounts, evm.timestamp, merkle.root);
  const sig = await signTreasuryMandate(accounts.owner, ROBINHOOD_TESTNET_CHAIN_ID, vault.address, mandate);
  const tslaLeaf = computePolicyLeaf(ROBINHOOD_TESTNET_CHAIN_ID, equities.tTSLA.address, venue.address, ASSET_CLASS_RWA_EQUITY);

  const intent = {
    intentNonce: keccak256(stringToHex("REPLAY_NONCE_UNIQUE")),
    targetAsset: equities.tTSLA.address,
    venue: venue.address,
    assetClassTag: ASSET_CLASS_RWA_EQUITY,
    isBuy: true,
    amountIn: 10_000_000_000n,
    minAmountOut: 1n,
    merkleProof: merkle.getProof(tslaLeaf),
    enclaveSignature: "0x",
    enclavePubkey: ZERO_BYTES32,
  };

  // First succeeds
  await evm.write({ from: accounts.agent.address, to: vault.address, abi: vault.abi, functionName: "executeRebalance", args: [mandate, sig, intent] });

  // Replay exact nonce -> IntentNonceAlreadyUsed
  await assert.rejects(
    () => evm.write({ from: accounts.agent.address, to: vault.address, abi: vault.abi, functionName: "executeRebalance", args: [mandate, sig, intent] }),
    (err) => err.revert?.errorName === "IntentNonceAlreadyUsed",
  );

  // Cross-chain signature replay (signed for Arbitrum Sepolia 421614 submitted on Robinhood 46630) -> InvalidMandateSignature
  const wrongChainSig = await signTreasuryMandate(accounts.owner, ARBITRUM_SEPOLIA_CHAIN_ID, vault.address, mandate);
  await assert.rejects(
    () =>
      evm.write({
        from: accounts.agent.address,
        to: vault.address,
        abi: vault.abi,
        functionName: "executeRebalance",
        args: [mandate, wrongChainSig, { ...intent, intentNonce: keccak256(stringToHex("WRONG_CHAIN_SIG")) }],
      }),
    (err) => err.revert?.errorName === "InvalidMandateSignature",
  );

  // Human Kill-Switch pause -> VaultPaused
  await evm.write({ from: accounts.owner.address, to: vault.address, abi: vault.abi, functionName: "setPaused", args: [true] });
  await assert.rejects(
    () =>
      evm.write({
        from: accounts.agent.address,
        to: vault.address,
        abi: vault.abi,
        functionName: "executeRebalance",
        args: [mandate, sig, { ...intent, intentNonce: keccak256(stringToHex("WHILE_PAUSED")) }],
      }),
    (err) => err.revert?.errorName === "VaultPaused",
  );
  await evm.write({ from: accounts.owner.address, to: vault.address, abi: vault.abi, functionName: "setPaused", args: [false] });

  // Expired mandate -> MandateExpired
  evm.advanceTime(90_000);
  await evm.write({ from: accounts.owner.address, to: vault.address, abi: vault.abi, functionName: "setMaxOracleAge", args: [200_000n] });
  await assert.rejects(
    () =>
      evm.write({
        from: accounts.agent.address,
        to: vault.address,
        abi: vault.abi,
        functionName: "executeRebalance",
        args: [mandate, sig, { ...intent, intentNonce: keccak256(stringToHex("AFTER_EXPIRY")) }],
      }),
    (err) => err.revert?.errorName === "MandateExpired",
  );

  // uint256.max overflow boundary test: BOTH Stylus WASM and Solidity return (false, REASON_NUMERIC_OVERFLOW = 10)
  const MAX_U256 = (1n << 256n) - 1n;
  const overflowArgs = [[10000], [0n], MAX_U256, MAX_U256, 100n, 100n, 100n, 500, 300, 50, 3500];
  const stylusRes = await evm.read({
    from: accounts.owner.address,
    to: STYLUS_RISK_KERNEL_ADDRESS,
    abi: RISK_KERNEL_ABI,
    functionName: "evaluatePortfolioRisk",
    args: overflowArgs,
  });
  const solRes = await evm.read({
    from: accounts.owner.address,
    to: solidityKernel.address,
    abi: RISK_KERNEL_ABI,
    functionName: "evaluatePortfolioRisk",
    args: overflowArgs,
  });
  assert.equal(stylusRes.result[0], false);
  assert.equal(stylusRes.result[1], 10);
  assert.deepEqual(stylusRes.result, solRes.result);
});
