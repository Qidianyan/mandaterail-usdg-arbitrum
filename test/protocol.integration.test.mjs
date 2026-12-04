import assert from "node:assert/strict";
import test from "node:test";
import { keccak256, stringToHex, concatHex } from "viem";
import {
  ARBITRUM_SEPOLIA_CHAIN_ID,
  ASSET_CLASS_RWA_EQUITY,
  ASSET_CLASS_USDG_SETTLEMENT,
  ROBINHOOD_TESTNET_CHAIN_ID,
  STYLUS_RISK_KERNEL_ADDRESS,
  computePolicyLeaf,
  deployFullMandateRailSuite,
  loadArtifact,
  signCrossChainRevocation,
  signEnclaveEd25519,
  signTreasuryMandate,
} from "./evm_stylus_harness.mjs";

const RISK_KERNEL_ABI = loadArtifact("IRiskKernel").abi;

test("1. Stylus Rust WASM vs Solidity Risk-Kernel version identity & live VM hook", async () => {
  const { evm, accounts, solidityKernel } = await deployFullMandateRailSuite({
    chainId: ROBINHOOD_TESTNET_CHAIN_ID,
    useStylusKernel: true,
  });

  const stylusVer = await evm.read({
    from: accounts.owner.address,
    to: STYLUS_RISK_KERNEL_ADDRESS,
    abi: RISK_KERNEL_ABI,
    functionName: "kernelVersion",
  });
  const solVer = await evm.read({
    from: accounts.owner.address,
    to: solidityKernel.address,
    abi: RISK_KERNEL_ABI,
    functionName: "kernelVersion",
  });

  assert.equal(stylusVer.result, "STYLUS-MANDATERAIL-RISK-V2");
  assert.equal(solVer.result, "SOLIDITY-MANDATERAIL-RISK-V2");
  assert.ok(evm.stylusCallCount >= 1);
});

test("2. Full USDG -> Robinhood RWA rebalance lifecycle with dryRunPolicy, atomic settlement & epoch rollover", async () => {
  const suite = await deployFullMandateRailSuite({
    chainId: ROBINHOOD_TESTNET_CHAIN_ID,
    useStylusKernel: true,
  });
  const { evm, accounts, usdg, vault, venue, equities, merkle } = suite;

  const nowTs = evm.timestamp;
  const mandate = {
    mandateId: keccak256(stringToHex("MANDATE_SAO_PAULO_INSTITUTIONAL_01")),
    agent: accounts.agent.address,
    maxSingleTradeUsdg: 50_000_000_000n, // 50,000 USDG
    maxEpochSpendUsdg: 80_000_000_000n,  // 80,000 USDG / 24h epoch
    epochDurationSeconds: 86_400n,
    validAfter: nowTs - 60n,
    deadline: nowTs + 7n * 86_400n,
    maxVarBps: 500,           // 5.00% 1-day 99% VaR cap
    maxDrawdownBps: 400,      // 4.00% HWM drawdown cap
    maxSlippageBps: 50,       // 0.50% max slippage/TWAP dev
    maxAssetWeightBps: 3000,  // 30.00% max single tokenized equity
    policyMerkleRoot: merkle.root,
    requireEnclaveCosign: false,
  };
  const ownerSig = await signTreasuryMandate(accounts.owner, ROBINHOOD_TESTNET_CHAIN_ID, vault.address, mandate);

  // Step A: dryRunRebalance for 40,000 USDG -> tTSLA (16% of 250k portfolio)
  const tslaLeaf = computePolicyLeaf(
    ROBINHOOD_TESTNET_CHAIN_ID,
    equities.tTSLA.address,
    venue.address,
    ASSET_CLASS_RWA_EQUITY,
  );
  const buyTslaIntent = {
    intentNonce: keccak256(stringToHex("INTENT_BUY_TSLA_1")),
    targetAsset: equities.tTSLA.address,
    venue: venue.address,
    assetClassTag: ASSET_CLASS_RWA_EQUITY,
    isBuy: true,
    amountIn: 40_000_000_000n, // 40,000 USDG
    minAmountOut: 150n * 10n ** 18n,
    merkleProof: merkle.getProof(tslaLeaf),
    enclaveSignature: "0x",
    enclavePubkey: "0x0000000000000000000000000000000000000000000000000000000000000000",
  };

  const dry = await evm.read({
    from: accounts.agent.address,
    to: vault.address,
    abi: vault.abi,
    functionName: "dryRunRebalance",
    args: [mandate, ownerSig, buyTslaIntent],
  });
  assert.equal(dry.result.allowed, true);
  assert.equal(dry.result.reasonCode, 0);
  assert.ok(dry.result.portfolioVarBps > 0 && dry.result.portfolioVarBps <= 500);
  assert.equal(dry.result.slippageBps, 12); // venue institutional 12 bps spread

  // Step B: Execute atomic USDG -> tTSLA rebalance
  const stylusBefore = evm.stylusCallCount;
  const tx1 = await evm.write({
    from: accounts.agent.address,
    to: vault.address,
    abi: vault.abi,
    functionName: "executeRebalance",
    args: [mandate, ownerSig, buyTslaIntent],
  });
  assert.ok(evm.stylusCallCount >= stylusBefore + 2, "must invoke Stylus Merkle + Risk evaluation");
  assert.ok(tx1.gasUsed > 50_000n);

  const tslaBal = await evm.read({
    from: accounts.owner.address,
    to: equities.tTSLA.address,
    abi: equities.tTSLA.abi,
    functionName: "balanceOf",
    args: [vault.address],
  });
  assert.ok(tslaBal.result > 160n * 10n ** 18n, "vault must hold real tTSLA shares");

  // Step C: Execute second rebalance 40,000 USDG -> tAMZN (reaches exact 80,000 USDG epoch cap)
  const amznLeaf = computePolicyLeaf(
    ROBINHOOD_TESTNET_CHAIN_ID,
    equities.tAMZN.address,
    venue.address,
    ASSET_CLASS_RWA_EQUITY,
  );
  await evm.write({
    from: accounts.agent.address,
    to: vault.address,
    abi: vault.abi,
    functionName: "executeRebalance",
    args: [
      mandate,
      ownerSig,
      {
        intentNonce: keccak256(stringToHex("INTENT_BUY_AMZN_1")),
        targetAsset: equities.tAMZN.address,
        venue: venue.address,
        assetClassTag: ASSET_CLASS_RWA_EQUITY,
        isBuy: true,
        amountIn: 40_000_000_000n,
        minAmountOut: 180n * 10n ** 18n,
        merkleProof: merkle.getProof(amznLeaf),
        enclaveSignature: "0x",
        enclavePubkey: "0x0000000000000000000000000000000000000000000000000000000000000000",
      },
    ],
  });

  // Step D: Third trade in same epoch MUST fail with EpochSpendCapExceeded
  const pltrLeaf = computePolicyLeaf(
    ROBINHOOD_TESTNET_CHAIN_ID,
    equities.tPLTR.address,
    venue.address,
    ASSET_CLASS_RWA_EQUITY,
  );
  const pltrIntent = {
    intentNonce: keccak256(stringToHex("INTENT_BUY_PLTR_1")),
    targetAsset: equities.tPLTR.address,
    venue: venue.address,
    assetClassTag: ASSET_CLASS_RWA_EQUITY,
    isBuy: true,
    amountIn: 10_000_000_000n,
    minAmountOut: 100n * 10n ** 18n,
    merkleProof: merkle.getProof(pltrLeaf),
    enclaveSignature: "0x",
    enclavePubkey: "0x0000000000000000000000000000000000000000000000000000000000000000",
  };
  await assert.rejects(
    () =>
      evm.write({
        from: accounts.agent.address,
        to: vault.address,
        abi: vault.abi,
        functionName: "executeRebalance",
        args: [mandate, ownerSig, pltrIntent],
      }),
    (err) => err.revert?.errorName === "EpochSpendCapExceeded",
  );

  // Step E: Advance time by 1 epoch (86,400s), refresh oracle prices -> Epoch N+1 executes cleanly!
  evm.advanceTime(86_400);
  for (const eq of suite.equityList) {
    await evm.write({
      from: accounts.owner.address,
      to: suite.oracle.address,
      abi: suite.oracle.abi,
      functionName: "setPrice",
      args: [eq.address, eq.markE8, eq.twapE8],
    });
  }
  await evm.write({
    from: accounts.agent.address,
    to: vault.address,
    abi: vault.abi,
    functionName: "executeRebalance",
    args: [mandate, ownerSig, pltrIntent],
  });

  // Step F: Direct Paxos USDG institutional settlement to Merkle-allowlisted LP counterparty
  const lpLeaf = computePolicyLeaf(
    ROBINHOOD_TESTNET_CHAIN_ID,
    accounts.lp.address,
    venue.address,
    ASSET_CLASS_USDG_SETTLEMENT,
  );
  await evm.write({
    from: accounts.agent.address,
    to: vault.address,
    abi: vault.abi,
    functionName: "executeUsdgSettlement",
    args: [
      mandate,
      ownerSig,
      {
        intentNonce: keccak256(stringToHex("INTENT_USDG_SETTLE_1")),
        recipient: accounts.lp.address,
        venueTag: venue.address,
        assetClassTag: ASSET_CLASS_USDG_SETTLEMENT,
        amountUsdg: 5_000_000_000n, // 5,000 USDG
        merkleProof: merkle.getProof(lpLeaf),
        enclaveSignature: "0x",
        enclavePubkey: "0x0000000000000000000000000000000000000000000000000000000000000000",
      },
    ],
  });

  const lpBal = await evm.read({
    from: accounts.owner.address,
    to: usdg.address,
    abi: usdg.abi,
    functionName: "balanceOf",
    args: [accounts.lp.address],
  });
  assert.equal(lpBal.result, 5_000_000_000n);
});

test("3. Dual-factor EIP-712 + Stylus WASM RFC 8032 Ed25519 TEE/Enclave co-signing", async () => {
  const { evm, accounts, vault, venue, equities, merkle } = await deployFullMandateRailSuite({
    chainId: ROBINHOOD_TESTNET_CHAIN_ID,
    useStylusKernel: true,
  });

  const enclaveSeed = keccak256(stringToHex("TEE_ENCLAVE_SESSION_SEED_SAO_PAULO_V2"));
  const nowTs = evm.timestamp;
  const mandate = {
    mandateId: keccak256(stringToHex("MANDATE_DUAL_FACTOR_ED25519")),
    agent: accounts.agent.address,
    maxSingleTradeUsdg: 30_000_000_000n,
    maxEpochSpendUsdg: 60_000_000_000n,
    epochDurationSeconds: 86_400n,
    validAfter: nowTs - 10n,
    deadline: nowTs + 86_400n,
    maxVarBps: 500,
    maxDrawdownBps: 400,
    maxSlippageBps: 50,
    maxAssetWeightBps: 3000,
    policyMerkleRoot: merkle.root,
    requireEnclaveCosign: true,
  };
  const ownerSig = await signTreasuryMandate(accounts.owner, ROBINHOOD_TESTNET_CHAIN_ID, vault.address, mandate);
  const digest = (
    await evm.read({
      from: accounts.owner.address,
      to: vault.address,
      abi: vault.abi,
      functionName: "computeMandateDigest",
      args: [mandate],
    })
  ).result;

  const intentNonce = keccak256(stringToHex("ENCLAVE_INTENT_01"));
  const intentDigest = keccak256(concatHex([digest, intentNonce]));
  const signed = signEnclaveEd25519(enclaveSeed, intentDigest);

  // Register derived Ed25519 enclave signer on vault
  await evm.write({
    from: accounts.owner.address,
    to: vault.address,
    abi: vault.abi,
    functionName: "setApprovedEnclaveSigner",
    args: [signed.derivedSigner, true],
  });

  const tslaLeaf = computePolicyLeaf(
    ROBINHOOD_TESTNET_CHAIN_ID,
    equities.tTSLA.address,
    venue.address,
    ASSET_CLASS_RWA_EQUITY,
  );

  // Valid Ed25519 co-sig succeeds inside Stylus Rust WASM!
  await evm.write({
    from: accounts.agent.address,
    to: vault.address,
    abi: vault.abi,
    functionName: "executeRebalance",
    args: [
      mandate,
      ownerSig,
      {
        intentNonce,
        targetAsset: equities.tTSLA.address,
        venue: venue.address,
        assetClassTag: ASSET_CLASS_RWA_EQUITY,
        isBuy: true,
        amountIn: 25_000_000_000n,
        minAmountOut: 90n * 10n ** 18n,
        merkleProof: merkle.getProof(tslaLeaf),
        enclaveSignature: signed.signature,
        enclavePubkey: signed.pubkey,
      },
    ],
  });

  // Forged / tampered Ed25519 co-sig reverts with InvalidEnclaveSignature!
  const badNonce = keccak256(stringToHex("ENCLAVE_INTENT_02_BAD"));
  await assert.rejects(
    () =>
      evm.write({
        from: accounts.agent.address,
        to: vault.address,
        abi: vault.abi,
        functionName: "executeRebalance",
        args: [
          mandate,
          ownerSig,
          {
            intentNonce: badNonce,
            targetAsset: equities.tTSLA.address,
            venue: venue.address,
            assetClassTag: ASSET_CLASS_RWA_EQUITY,
            isBuy: true,
            amountIn: 10_000_000_000n,
            minAmountOut: 30n * 10n ** 18n,
            merkleProof: merkle.getProof(tslaLeaf),
            enclaveSignature: signed.signature, // signed for different nonce!
            enclavePubkey: signed.pubkey,
          },
        ],
      }),
    (err) => err.revert?.errorName === "InvalidEnclaveSignature",
  );
});

test("4. Cross-Chain Policy Router (Arbitrum Sepolia 421614 <-> Robinhood Chain 46630) USDG quota & global revocation", async () => {
  const arb = await deployFullMandateRailSuite({ chainId: ARBITRUM_SEPOLIA_CHAIN_ID });
  const rh = await deployFullMandateRailSuite({ chainId: ROBINHOOD_TESTNET_CHAIN_ID });

  const owner = arb.accounts.owner.address;

  // Pair Arbitrum Sepolia Router <-> Robinhood Chain Testnet Router
  await arb.evm.write({
    from: owner,
    to: arb.router.address,
    abi: arb.router.abi,
    functionName: "configurePeerChain",
    args: [BigInt(ROBINHOOD_TESTNET_CHAIN_ID), rh.router.address, 50_000_000_000n, true],
  });
  await rh.evm.write({
    from: owner,
    to: rh.router.address,
    abi: rh.router.abi,
    functionName: "configurePeerChain",
    args: [BigInt(ARBITRUM_SEPOLIA_CHAIN_ID), arb.router.address, 50_000_000_000n, true],
  });

  // 1. Dispatch 40,000 USDG Arbitrum -> Robinhood succeeds; +20,000 exceeds 50k cross-chain epoch cap
  await arb.evm.write({
    from: owner,
    to: arb.usdg.address,
    abi: arb.usdg.abi,
    functionName: "approve",
    args: [arb.router.address, 60_000_000_000n],
  });
  await arb.evm.write({
    from: owner,
    to: arb.router.address,
    abi: arb.router.abi,
    functionName: "dispatchCrossChainUsdg",
    args: [BigInt(ROBINHOOD_TESTNET_CHAIN_ID), rh.vault.address, 40_000_000_000n],
  });
  await assert.rejects(
    () =>
      arb.evm.write({
        from: owner,
        to: arb.router.address,
        abi: arb.router.abi,
        functionName: "dispatchCrossChainUsdg",
        args: [BigInt(ROBINHOOD_TESTNET_CHAIN_ID), rh.vault.address, 20_000_000_000n],
      }),
    (err) => err.revert?.errorName === "CrossChainEpochCapExceeded",
  );

  // 2. Broadcast global mandate kill-switch from Arbitrum -> relay EIP-712 packet to Robinhood Chain
  const sharedMandateId = keccak256(stringToHex("GLOBAL_AGENT_MANDATE_V2"));
  await arb.evm.write({
    from: owner,
    to: arb.router.address,
    abi: arb.router.abi,
    functionName: "broadcastGlobalRevocation",
    args: [BigInt(ROBINHOOD_TESTNET_CHAIN_ID), sharedMandateId, "Prompt injection anomaly detected on Arbitrum"],
  });

  const packetNonce = keccak256(stringToHex("REVOKE_PKT_001"));
  const deadline = rh.evm.timestamp + 3600n;
  const sig = await signCrossChainRevocation(rh.accounts.owner, ROBINHOOD_TESTNET_CHAIN_ID, rh.router.address, {
    srcChainId: ARBITRUM_SEPOLIA_CHAIN_ID,
    mandateId: sharedMandateId,
    packetNonce,
    deadline,
  });

  await rh.evm.write({
    from: rh.accounts.agent.address, // permissionless relayer submits owner-signed packet
    to: rh.router.address,
    abi: rh.router.abi,
    functionName: "receiveCrossChainRevocation",
    args: [BigInt(ARBITRUM_SEPOLIA_CHAIN_ID), arb.router.address, sharedMandateId, packetNonce, deadline, sig],
  });

  // Verify Robinhood Chain Vault immediately froze that mandateId!
  const revokedOnRh = await rh.evm.read({
    from: owner,
    to: rh.vault.address,
    abi: rh.vault.abi,
    functionName: "revokedMandates",
    args: [sharedMandateId],
  });
  assert.equal(revokedOnRh.result, true);

  // Replaying exact same cross-chain revocation packet reverts PacketAlreadyConsumed
  await assert.rejects(
    () =>
      rh.evm.write({
        from: rh.accounts.attacker.address,
        to: rh.router.address,
        abi: rh.router.abi,
        functionName: "receiveCrossChainRevocation",
        args: [BigInt(ARBITRUM_SEPOLIA_CHAIN_ID), arb.router.address, sharedMandateId, packetNonce, deadline, sig],
      }),
    (err) => err.revert?.errorName === "PacketAlreadyConsumed",
  );
});
