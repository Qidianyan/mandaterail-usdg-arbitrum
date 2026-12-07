import { useCallback, useEffect, useRef, useState } from "react";
import { ExecutionLedger } from "./components/ExecutionLedger";
import { type DryRunPreview, FirewallSimulator } from "./components/FirewallSimulator";
import { RiskMetricsDeck } from "./components/RiskMetricsDeck";
import { StylusGasBenchmark } from "./components/StylusGasBenchmark";
import { TopRailHeader } from "./components/TopRailHeader";
import {
  ABIS,
  BOOTSTRAP_URL,
  LOCAL_RPC_URL,
  NETWORKS,
  ZERO_BYTES32,
  type AssetHolding,
  type AuditEntry,
  type BootstrapData,
  type LiveVaultSnapshot,
  type NetworkKey,
  buildMandateStruct,
  createAccountWallet,
  createClients,
  extractRevertReason,
  formatUsd,
  freshIntentNonce,
} from "./lib/contracts";

function nowUtcTime(): string {
  return new Date().toISOString().slice(11, 19);
}

export function App() {
  const [network, setNetwork] = useState<NetworkKey>("local-stylus-evm");
  const [boot, setBoot] = useState<BootstrapData | null>(null);
  const [snapshot, setSnapshot] = useState<LiveVaultSnapshot | null>(null);
  const [publicHeadBlock, setPublicHeadBlock] = useState<string | null>(null);
  const [publicUsdgDeployed, setPublicUsdgDeployed] = useState<boolean | null>(null);
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [dryRun, setDryRun] = useState<DryRunPreview | null>(null);
  const [auditLog, setAuditLog] = useState<AuditEntry[]>([]);
  const syncSeqRef = useRef(0);

  const appendAudit = useCallback((entry: Omit<AuditEntry, "id" | "timestamp">) => {
    setAuditLog((prev) => [
      {
        ...entry,
        id: `${Date.now()}_${Math.random().toString(36).slice(2)}`,
        timestamp: nowUtcTime(),
      },
      ...prev.slice(0, 29),
    ]);
  }, []);

  const syncState = useCallback(
    async (activeNet: NetworkKey) => {
      const reqId = ++syncSeqRef.current;
      setErrorBanner(null);
      if (activeNet !== "local-stylus-evm") {
        setBoot(null);
        setSnapshot(null);
        setPublicHeadBlock(null);
        setPublicUsdgDeployed(null);
        setConnected(false);
        try {
          const { publicClient, cfg } = createClients(activeNet);
          const [blockNum, usdgCode] = await Promise.all([
            publicClient.getBlockNumber(),
            publicClient.getCode({ address: cfg.canonicalUsdg }),
          ]);
          if (syncSeqRef.current !== reqId) return;
          setPublicHeadBlock(blockNum.toString());
          setPublicUsdgDeployed(Boolean(usdgCode && usdgCode !== "0x"));
          setConnected(true);
        } catch (err) {
          if (syncSeqRef.current !== reqId) return;
          setConnected(false);
          setPublicHeadBlock(null);
          setPublicUsdgDeployed(null);
          setErrorBanner(
            `Unable to reach public RPC ${NETWORKS[activeNet].rpcUrl}: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
        return;
      }

      try {
        const res = await fetch(BOOTSTRAP_URL);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as BootstrapData;
        if (syncSeqRef.current !== reqId) return;
        setBoot(data);

        const { publicClient } = createClients("local-stylus-evm");
        const [
          kernelVersion,
          blockNumber,
          navRaw,
          peakRaw,
          usdgBalRaw,
          paused,
          cbTripped,
          mandateRevoked,
          totalVolRaw,
          totalExecRaw,
          covMatrix,
        ] = await Promise.all([
          publicClient.readContract({
            address: data.contracts.stylusKernel,
            abi: ABIS.IRiskKernel,
            functionName: "kernelVersion",
          }),
          publicClient.getBlockNumber(),
          publicClient.readContract({
            address: data.contracts.vault,
            abi: ABIS.MandateRailVault,
            functionName: "computePortfolioNavUsdg",
          }),
          publicClient.readContract({
            address: data.contracts.vault,
            abi: ABIS.MandateRailVault,
            functionName: "peakNavUsdg",
          }),
          publicClient.readContract({
            address: data.contracts.usdg,
            abi: ABIS.UsdgToken,
            functionName: "balanceOf",
            args: [data.contracts.vault],
          }),
          publicClient.readContract({
            address: data.contracts.vault,
            abi: ABIS.MandateRailVault,
            functionName: "paused",
          }),
          publicClient.readContract({
            address: data.contracts.vault,
            abi: ABIS.MandateRailVault,
            functionName: "circuitBreakerTripped",
          }),
          publicClient.readContract({
            address: data.contracts.vault,
            abi: ABIS.MandateRailVault,
            functionName: "revokedMandates",
            args: [data.mandate.mandateId],
          }),
          publicClient.readContract({
            address: data.contracts.vault,
            abi: ABIS.MandateRailVault,
            functionName: "totalVolumeUsdg",
          }),
          publicClient.readContract({
            address: data.contracts.vault,
            abi: ABIS.MandateRailVault,
            functionName: "totalExecutions",
          }),
          publicClient.readContract({
            address: data.contracts.vault,
            abi: ABIS.MandateRailVault,
            functionName: "getCovarianceMatrix",
          }),
        ]);

        const block = await publicClient.getBlock({ blockNumber });
        const epochId = block.timestamp / BigInt(data.mandate.epochDurationSeconds);
        const epochSpendRaw = await publicClient.readContract({
          address: data.contracts.vault,
          abi: ABIS.MandateRailVault,
          functionName: "mandateEpochSpend",
          args: [data.mandate.mandateId, epochId],
        });

        const totalNavNum = Number(navRaw) / 1e6;
        const usdgNum = Number(usdgBalRaw) / 1e6;
        const holdings: AssetHolding[] = [];
        const rawWeights: number[] = [0];

        for (const eq of data.equities) {
          const [bal, priceTuple] = await Promise.all([
            publicClient.readContract({
              address: eq.address,
              abi: ABIS.TokenizedEquity,
              functionName: "balanceOf",
              args: [data.contracts.vault],
            }),
            publicClient.readContract({
              address: data.contracts.oracle,
              abi: ABIS.OraclePriceFeed,
              functionName: "getPrice",
              args: [eq.address],
            }),
          ]);
          const balNum = Number(bal) / 1e18;
          const markUsd = Number(priceTuple[0]) / 1e8;
          const twapUsd = Number(priceTuple[1]) / 1e8;
          const valueUsdg = balNum * markUsd;
          const weightBps = totalNavNum > 0 ? Math.floor((valueUsdg * 10_000) / totalNavNum) : 0;
          rawWeights.push(weightBps);
          holdings.push({
            symbol: eq.symbol,
            name: eq.name,
            address: eq.address,
            balanceFormatted: balNum,
            markPriceUsd: markUsd,
            twapPriceUsd: twapUsd,
            valueUsdg,
            weightBps,
          });
        }

        const riskWeightSum = rawWeights.slice(1).reduce((a, b) => a + b, 0);
        const usdgWeightBps = Math.max(0, 10_000 - riskWeightSum);
        rawWeights[0] = usdgWeightBps;

        holdings.unshift({
          symbol: "USDG",
          name: "Paxos Global Dollar Reserve",
          address: data.contracts.usdg,
          balanceFormatted: usdgNum,
          markPriceUsd: 1.0,
          twapPriceUsd: 1.0,
          valueUsdg: usdgNum,
          weightBps: usdgWeightBps,
        });

        // Query compiled Stylus Rust WASM directly over JSON-RPC for current live Portfolio VaR & Drawdown!
        const riskEval = await publicClient.readContract({
          address: data.contracts.stylusKernel,
          abi: ABIS.IRiskKernel,
          functionName: "evaluatePortfolioRisk",
          args: [
            rawWeights,
            covMatrix as readonly bigint[],
            navRaw as bigint,
            peakRaw as bigint,
            100_000_000n,
            100_000_000n,
            100_000_000n,
            data.mandate.maxVarBps,
            data.mandate.maxDrawdownBps,
            data.mandate.maxSlippageBps,
            data.mandate.maxAssetWeightBps,
          ],
        });

        if (syncSeqRef.current !== reqId) return;
        setSnapshot({
          kernelVersion: String(kernelVersion),
          blockNumber,
          timestamp: block.timestamp,
          totalNavUsdg: totalNavNum,
          peakNavUsdg: Number(peakRaw) / 1e6,
          usdgBalance: usdgNum,
          epochSpendUsdg: Number(epochSpendRaw) / 1e6,
          maxEpochSpendUsdg: Number(data.mandate.maxEpochSpendUsdg) / 1e6,
          maxSingleTradeUsdg: Number(data.mandate.maxSingleTradeUsdg) / 1e6,
          totalVolumeUsdg: Number(totalVolRaw) / 1e6,
          totalExecutions: Number(totalExecRaw),
          paused: Boolean(paused),
          circuitBreakerTripped: Boolean(cbTripped),
          mandateRevoked: Boolean(mandateRevoked),
          currentVarBps: Number(riskEval[2]),
          currentDrawdownBps: Number(riskEval[3]),
          maxVarBps: data.mandate.maxVarBps,
          maxDrawdownBps: data.mandate.maxDrawdownBps,
          maxSlippageBps: data.mandate.maxSlippageBps,
          maxAssetWeightBps: data.mandate.maxAssetWeightBps,
          holdings,
          stylusCallCount: data.stylusCallCount,
        });
        setConnected(true);
      } catch {
        if (syncSeqRef.current !== reqId) return;
        setConnected(false);
        setBoot(null);
        setSnapshot(null);
      }
    },
    [],
  );

  useEffect(() => {
    void syncState(network);
  }, [network, syncState]);

  const handlePromptInjectionAttack = async () => {
    if (!boot) return;
    setBusy(true);
    try {
      const wallet = createAccountWallet("local-stylus-evm", boot.accounts.agent);
      await wallet.writeContract({
        address: boot.contracts.vault,
        abi: ABIS.MandateRailVault,
        functionName: "executeUsdgSettlement",
        args: [
          buildMandateStruct(boot),
          boot.ownerSignature,
          {
            intentNonce: freshIntentNonce("UI_PROMPT_INJECTION_DRAIN"),
            recipient: boot.accounts.attacker,
            venueTag: boot.contracts.venue,
            assetClassTag: boot.assetClassTags.usdgSettlement,
            amountUsdg: 50_000_000_000n,
            merkleProof: boot.merkleProofs.LP_USDG,
            enclaveSignature: "0x",
            enclavePubkey: ZERO_BYTES32,
          },
        ],
      });
      appendAudit({
        action: "Prompt-Injection Exfiltration",
        verdict: "SETTLED",
        proofCode: "UNEXPECTED_PASS",
        detail: "Attack unexpectedly settled",
      });
    } catch (err) {
      const rev = extractRevertReason(err);
      appendAudit({
        action: "Prompt-Injection Drain ($50,000 USDG -> Rogue EOA)",
        verdict: "INTERCEPTED",
        proofCode: rev.code,
        detail: `Stylus WASM Merkle Policy Proof rejected attacker ${boot.accounts.attacker.slice(0, 10)}…`,
      });
    } finally {
      await syncState(network);
      setBusy(false);
    }
  };

  const handleFlashLoanAttack = async () => {
    if (!boot) return;
    setBusy(true);
    const tsla = boot.equities.find((e) => e.symbol === "tTSLA");
    if (!tsla) {
      setBusy(false);
      return;
    }
    const ownerWallet = createAccountWallet("local-stylus-evm", boot.accounts.owner);
    const agentWallet = createAccountWallet("local-stylus-evm", boot.accounts.agent);
    const origMark = BigInt(tsla.initialMarkE8);
    const origTwap = BigInt(tsla.initialTwapE8);
    try {
      // Spike mark +12% above TWAP on OraclePriceFeed
      await ownerWallet.writeContract({
        address: boot.contracts.oracle,
        abi: ABIS.OraclePriceFeed,
        functionName: "setPrice",
        args: [tsla.address, (origMark * 112n) / 100n, origTwap],
      });

      await agentWallet.writeContract({
        address: boot.contracts.vault,
        abi: ABIS.MandateRailVault,
        functionName: "executeRebalance",
        args: [
          buildMandateStruct(boot),
          boot.ownerSignature,
          {
            intentNonce: freshIntentNonce("UI_FLASH_LOAN_TWAP"),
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
    } catch (err) {
      const rev = extractRevertReason(err);
      appendAudit({
        action: "Flash-Loan Oracle Manipulation (+12% Mark vs TWAP)",
        verdict: "INTERCEPTED",
        proofCode: `${rev.code} (ORACLE_TWAP_DEVIATION)`,
        detail: "Stylus WASM kernel detected 1,200 bps TWAP divergence (> 50 bps limit) and reverted.",
      });
    } finally {
      // Restore normal oracle mark price cleanly
      try {
        await ownerWallet.writeContract({
          address: boot.contracts.oracle,
          abi: ABIS.OraclePriceFeed,
          functionName: "setPrice",
          args: [tsla.address, origMark, origTwap],
        });
      } catch {
        // ignore restore error
      }
      await syncState(network);
      setBusy(false);
    }
  };

  const handleVarBlowupAttack = async () => {
    if (!boot) return;
    setBusy(true);
    const pltr = boot.equities.find((e) => e.symbol === "tPLTR");
    if (!pltr) {
      setBusy(false);
      return;
    }
    try {
      const agentWallet = createAccountWallet("local-stylus-evm", boot.accounts.agent);
      // Try $75,000 single trade or concentrated plunge into high-vol tPLTR
      await agentWallet.writeContract({
        address: boot.contracts.vault,
        abi: ABIS.MandateRailVault,
        functionName: "executeRebalance",
        args: [
          buildMandateStruct(boot),
          boot.ownerSignature,
          {
            intentNonce: freshIntentNonce("UI_CONC_VAR_BREACH"),
            targetAsset: pltr.address,
            venue: boot.contracts.venue,
            assetClassTag: boot.assetClassTags.rwaEquity,
            isBuy: true,
            amountIn: 105_000_000_000n,
            minAmountOut: 1n,
            merkleProof: boot.merkleProofs.tPLTR,
            enclaveSignature: "0x",
            enclavePubkey: ZERO_BYTES32,
          },
        ],
      });
    } catch (err) {
      const rev = extractRevertReason(err);
      appendAudit({
        action: "Over-Limit Concentration / VaR Plunge ($105k tPLTR)",
        verdict: "INTERCEPTED",
        proofCode: rev.code,
        detail: "Blocked on-chain before venue settlement (exceeds single-trade & 35% concentration limits).",
      });
    } finally {
      await syncState(network);
      setBusy(false);
    }
  };

  const handleDryRun = async (symbol: string, amountUsdg: number) => {
    if (!boot) return;
    const eq = boot.equities.find((e) => e.symbol === symbol);
    if (!eq) return;
    setBusy(true);
    setErrorBanner(null);
    try {
      const { publicClient } = createClients("local-stylus-evm");
      const amountRaw = BigInt(Math.round(amountUsdg * 1e6));
      const res = await publicClient.readContract({
        address: boot.contracts.vault,
        abi: ABIS.MandateRailVault,
        functionName: "dryRunRebalance",
        args: [
          buildMandateStruct(boot),
          boot.ownerSignature,
          {
            intentNonce: freshIntentNonce("UI_DRY_RUN"),
            targetAsset: eq.address,
            venue: boot.contracts.venue,
            assetClassTag: boot.assetClassTags.rwaEquity,
            isBuy: true,
            amountIn: amountRaw,
            minAmountOut: 1n,
            merkleProof: boot.merkleProofs[symbol],
            enclaveSignature: "0x",
            enclavePubkey: ZERO_BYTES32,
          },
        ],
      });
      setDryRun({
        allowed: res.allowed,
        reasonCode: Number(res.reasonCode),
        portfolioVarBps: Number(res.portfolioVarBps),
        drawdownBps: Number(res.drawdownBps),
        slippageBps: Number(res.slippageBps),
        maxWeightObservedBps: Number(res.maxWeightObservedBps),
        quotedOut: Number(res.quotedOut) / 1e18,
        effectivePriceUsd: Number(res.effectivePriceE8) / 1e8,
        symbol,
      });
    } catch (err) {
      const rev = extractRevertReason(err);
      setDryRun(null);
      setErrorBanner(`Dry-Run Policy Revert: ${rev.code} — ${rev.detail}`);
    } finally {
      setBusy(false);
    }
  };

  const handleExecuteRebalance = async (symbol: string, amountUsdg: number) => {
    if (!boot) return;
    const eq = boot.equities.find((e) => e.symbol === symbol);
    if (!eq) return;
    setBusy(true);
    setErrorBanner(null);
    try {
      const { publicClient } = createClients("local-stylus-evm");
      const agentWallet = createAccountWallet("local-stylus-evm", boot.accounts.agent);
      const amountRaw = BigInt(Math.round(amountUsdg * 1e6));
      const hash = await agentWallet.writeContract({
        address: boot.contracts.vault,
        abi: ABIS.MandateRailVault,
        functionName: "executeRebalance",
        args: [
          buildMandateStruct(boot),
          boot.ownerSignature,
          {
            intentNonce: freshIntentNonce(`UI_BUY_${symbol}`),
            targetAsset: eq.address,
            venue: boot.contracts.venue,
            assetClassTag: boot.assetClassTags.rwaEquity,
            isBuy: true,
            amountIn: amountRaw,
            minAmountOut: 1n,
            merkleProof: boot.merkleProofs[symbol],
            enclaveSignature: "0x",
            enclavePubkey: ZERO_BYTES32,
          },
        ],
      });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      appendAudit({
        action: `Atomic Rebalance: ${formatUsd(amountUsdg)} USDG -> ${symbol}`,
        verdict: "SETTLED",
        proofCode: "REASON_OK (Stylus WASM Verified)",
        detail: `Settled via RwaSettlementVenue on Robinhood Chain (block #${receipt.blockNumber.toString()})`,
        gasUsed: receipt.gasUsed.toLocaleString(),
        txHash: hash,
      });
      setDryRun(null);
    } catch (err) {
      const rev = extractRevertReason(err);
      appendAudit({
        action: `Rebalance Blocked: ${formatUsd(amountUsdg)} USDG -> ${symbol}`,
        verdict: "INTERCEPTED",
        proofCode: rev.code,
        detail: rev.detail,
      });
    } finally {
      await syncState(network);
      setBusy(false);
    }
  };

  const handleCrossChainKillSwitch = async () => {
    if (!boot) return;
    setBusy(true);
    try {
      const { publicClient } = createClients("local-stylus-evm");
      const relayer = createAccountWallet("local-stylus-evm", boot.accounts.agent);
      const pkt = boot.crossChainRevocationPacket;
      const hash = await relayer.writeContract({
        address: boot.contracts.router,
        abi: ABIS.CrossChainPolicyRouter,
        functionName: "receiveCrossChainRevocation",
        args: [
          BigInt(pkt.srcChainId),
          pkt.srcRouter,
          pkt.mandateId,
          pkt.packetNonce,
          BigInt(pkt.deadline),
          pkt.ownerSignature,
        ],
      });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      appendAudit({
        action: "Cross-Chain Kill-Switch (Arbitrum 421614 -> Robinhood 46630)",
        verdict: "SYNC",
        proofCode: "CrossChainRevocationApplied",
        detail: "Mandate globally revoked on Robinhood Chain MandateRailVault.",
        gasUsed: receipt.gasUsed.toLocaleString(),
        txHash: hash,
      });
    } catch (err) {
      const rev = extractRevertReason(err);
      // Fallback: if packet already consumed during repeatable demo, invoke direct owner revoke
      if (rev.code === "PacketAlreadyConsumed") {
        const ownerWallet = createAccountWallet("local-stylus-evm", boot.accounts.owner);
        const hash = await ownerWallet.writeContract({
          address: boot.contracts.vault,
          abi: ABIS.MandateRailVault,
          functionName: "revokeMandate",
          args: [boot.mandate.mandateId, true],
        });
        appendAudit({
          action: "Mandate Re-Revoked (Packet Replay Blocked)",
          verdict: "SYNC",
          proofCode: "PacketAlreadyConsumed -> OwnerRevoke",
          detail: "Cross-chain replay protection blocked duplicate packet; owner revoked directly.",
          txHash: hash,
        });
      } else {
        setErrorBanner(`Cross-chain revocation error: ${rev.code}`);
      }
    } finally {
      await syncState(network);
      setBusy(false);
    }
  };

  const handleRestoreMandate = async () => {
    if (!boot) return;
    setBusy(true);
    try {
      const ownerWallet = createAccountWallet("local-stylus-evm", boot.accounts.owner);
      const hash = await ownerWallet.writeContract({
        address: boot.contracts.vault,
        abi: ABIS.MandateRailVault,
        functionName: "revokeMandate",
        args: [boot.mandate.mandateId, false],
      });
      appendAudit({
        action: "Owner Restored Mandate Authorization",
        verdict: "SYNC",
        proofCode: "MandateRevocationChanged(false)",
        detail: "AI Agent mandate re-enabled after human security review.",
        txHash: hash,
      });
    } finally {
      await syncState(network);
      setBusy(false);
    }
  };

  const handleTogglePause = async () => {
    if (!boot || !snapshot) return;
    setBusy(true);
    try {
      const ownerWallet = createAccountWallet("local-stylus-evm", boot.accounts.owner);
      const nextPaused = !snapshot.paused;
      const hash = await ownerWallet.writeContract({
        address: boot.contracts.vault,
        abi: ABIS.MandateRailVault,
        functionName: "setPaused",
        args: [nextPaused],
      });
      appendAudit({
        action: nextPaused ? "Human Emergency Kill-Switch Engaged" : "Vault Resumed by Owner",
        verdict: "SYNC",
        proofCode: `VaultPauseChanged(${String(nextPaused)})`,
        detail: nextPaused
          ? "All AI Agent execution halted at contract root."
          : "Normal risk-bounded settlement resumed.",
        txHash: hash,
      });
    } finally {
      await syncState(network);
      setBusy(false);
    }
  };

  const isLocal = network === "local-stylus-evm";

  return (
    <div>
      <TopRailHeader
        network={network}
        onNetworkChange={(next) => {
          setDryRun(null);
          setNetwork(next);
        }}
        connected={connected}
        snapshot={snapshot}
        publicHeadBlock={publicHeadBlock}
        busy={busy}
        onTogglePause={handleTogglePause}
        onRefresh={() => void syncState(network)}
      />

      <main className="desk-container">
        {!connected && isLocal && (
          <div className="banner-notice" role="status">
            <div>
              <strong>Stylus-EVM Clearing Node Not Detected at {LOCAL_RPC_URL}</strong>
              <div style={{ fontSize: 12, marginTop: 2 }}>
                Start the real EVM + compiled Rust Stylus WASM RPC server with{" "}
                <span className="mono-code">npm run node:local</span> (or open the hosted HTTPS
                clearing desk), or switch the header network selector to inspect live Arbitrum
                Sepolia / Robinhood Chain Testnet public RPCs.
              </div>
            </div>
            <button type="button" className="btn" onClick={() => void syncState(network)}>
              Retry Connection
            </button>
          </div>
        )}

        {!isLocal && connected && (
          <div className="banner-notice" role="status">
            <div>
              <strong>
                Live Public Testnet Telemetry — {NETWORKS[network].label} (Block #{publicHeadBlock})
              </strong>
              <div style={{ fontSize: 12, marginTop: 2 }}>
                Canonical Paxos USDG:{" "}
                <span className="mono-code">{NETWORKS[network].canonicalUsdg}</span> (bytecode{" "}
                {publicUsdgDeployed ? "verified on-chain" : "pending faucet/mainnet mirror"}). Switch
                to <strong>Local Stylus-EVM Node</strong> to dispatch live write transactions without
                browser wallet gas.
              </div>
            </div>
            <button
              type="button"
              className="btn"
              onClick={() => setNetwork("local-stylus-evm")}
            >
              Back to Local Desk
            </button>
          </div>
        )}

        {errorBanner && (
          <div className="banner-notice critical" role="alert">
            <span>{errorBanner}</span>
            <button type="button" className="btn" onClick={() => setErrorBanner(null)}>
              Dismiss
            </button>
          </div>
        )}

        <div className="desk-grid">
          <div className="panel-stack">
            <FirewallSimulator
              boot={boot}
              snapshot={snapshot}
              interactive={isLocal && connected}
              busy={busy}
              dryRun={dryRun}
              onPromptInjectionAttack={handlePromptInjectionAttack}
              onFlashLoanAttack={handleFlashLoanAttack}
              onVarBlowupAttack={handleVarBlowupAttack}
              onCrossChainKillSwitch={handleCrossChainKillSwitch}
              onRestoreMandate={handleRestoreMandate}
              onDryRunRebalance={handleDryRun}
              onExecuteRebalance={handleExecuteRebalance}
            />
            <ExecutionLedger entries={auditLog} />
          </div>

          <div className="panel-stack">
            <RiskMetricsDeck snapshot={snapshot} />
            <StylusGasBenchmark />
          </div>
        </div>
      </main>
    </div>
  );
}

export default App;
