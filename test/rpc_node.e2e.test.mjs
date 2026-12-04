import assert from "node:assert/strict";
import test from "node:test";
import { createPublicClient, createWalletClient, defineChain, http, keccak256, stringToHex } from "viem";
import { startLocalMandateRailNode } from "../scripts/local_evm_node.mjs";
import { loadArtifact } from "./evm_stylus_harness.mjs";

const ZERO_BYTES32 = "0x0000000000000000000000000000000000000000000000000000000000000000";

test("LIVE JSON-RPC E2E: viem drives real Solidity + Stylus WASM contracts over HTTP 127.0.0.1", async () => {
  const node = await startLocalMandateRailNode({ port: 0, quiet: true });
  try {
    const bootRes = await fetch(`${node.rpcUrl}/mandaterail/bootstrap`);
    assert.equal(bootRes.status, 200);
    const boot = await bootRes.json();

    const chain = defineChain({
      id: boot.chainId,
      name: "Robinhood Local Stylus EVM",
      nativeCurrency: { name: "ETH", symbol: "ETH", decimals: 18 },
      rpcUrls: { default: { http: [node.rpcUrl] } },
    });

    const publicClient = createPublicClient({ chain, transport: http(node.rpcUrl) });
    const agentWallet = createWalletClient({
      account: boot.accounts.agent,
      chain,
      transport: http(node.rpcUrl),
    });

    const vaultAbi = loadArtifact("MandateRailVault").abi;
    const kernelAbi = loadArtifact("IRiskKernel").abi;

    // 1. Live eth_call into Stylus Rust WASM precompile over JSON-RPC
    const ver = await publicClient.readContract({
      address: boot.contracts.stylusKernel,
      abi: kernelAbi,
      functionName: "kernelVersion",
    });
    assert.equal(ver, "STYLUS-MANDATERAIL-RISK-V2");

    // 2. Live eth_call reading Portfolio NAV from MandateRailVault
    const nav = await publicClient.readContract({
      address: boot.contracts.vault,
      abi: vaultAbi,
      functionName: "computePortfolioNavUsdg",
    });
    assert.ok(nav > 240_000_000_000n, `expected live NAV > 240k USDG, got ${nav}`);

    const mandate = {
      ...boot.mandate,
      maxSingleTradeUsdg: BigInt(boot.mandate.maxSingleTradeUsdg),
      maxEpochSpendUsdg: BigInt(boot.mandate.maxEpochSpendUsdg),
      epochDurationSeconds: BigInt(boot.mandate.epochDurationSeconds),
      validAfter: BigInt(boot.mandate.validAfter),
      deadline: BigInt(boot.mandate.deadline),
    };

    const tsla = boot.equities.find((e) => e.symbol === "tTSLA");

    // 3. Live eth_sendTransaction executing valid USDG -> tTSLA rebalance over JSON-RPC
    const txHash = await agentWallet.writeContract({
      address: boot.contracts.vault,
      abi: vaultAbi,
      functionName: "executeRebalance",
      args: [
        mandate,
        boot.ownerSignature,
        {
          intentNonce: keccak256(stringToHex("RPC_E2E_VALID_TSLA_1")),
          targetAsset: tsla.address,
          venue: boot.contracts.venue,
          assetClassTag: boot.assetClassTags.rwaEquity,
          isBuy: true,
          amountIn: 20_000_000_000n,
          minAmountOut: 1n,
          merkleProof: boot.merkleProofs.tTSLA,
          enclaveSignature: "0x",
          enclavePubkey: ZERO_BYTES32,
        },
      ],
    });
    const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
    assert.equal(receipt.status, "success");
    assert.ok(receipt.logs.length >= 2);

    // 4. Live prompt-injection drain over JSON-RPC MUST revert with PolicyMerkleProofRejected
    await assert.rejects(
      () =>
        agentWallet.writeContract({
          address: boot.contracts.vault,
          abi: vaultAbi,
          functionName: "executeUsdgSettlement",
          args: [
            mandate,
            boot.ownerSignature,
            {
              intentNonce: keccak256(stringToHex("RPC_E2E_PROMPT_INJECTION_DRAIN")),
              recipient: boot.accounts.attacker,
              venueTag: boot.contracts.venue,
              assetClassTag: boot.assetClassTags.usdgSettlement,
              amountUsdg: 50_000_000_000n,
              merkleProof: boot.merkleProofs.LP_USDG,
              enclaveSignature: "0x",
              enclavePubkey: ZERO_BYTES32,
            },
          ],
        }),
      /PolicyMerkleProofRejected/,
    );
  } finally {
    await node.close();
  }
});
